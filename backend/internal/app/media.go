package app

import (
	"bytes"
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"strconv"
	"strings"

	"github.com/davidbyttow/govips/v2/vips"
)

func processImage(data []byte, preview bool) ([]byte, string, error) {
	// Check the signature before libvips can select a vector/document loader.
	jpeg := len(data) >= 3 && data[0] == 255 && data[1] == 216 && data[2] == 255
	png := bytes.HasPrefix(data, []byte{137, 80, 78, 71, 13, 10, 26, 10})
	webp := len(data) >= 12 && string(data[:4]) == "RIFF" && string(data[8:12]) == "WEBP"
	if !jpeg && !png && !webp {
		return nil, "", errors.New("unsupported image")
	}
	image, err := vips.LoadImageFromBuffer(data, vips.NewImportParams())
	if err != nil {
		return nil, "", err
	}
	defer image.Close()
	if int64(image.Width())*int64(image.Height()) > 40000000 || image.Pages() > 1 {
		return nil, "", errors.New("image too large or animated")
	}
	if err = image.AutoRotate(); err != nil {
		return nil, "", err
	}
	if preview {
		if err = image.Thumbnail(1200, 630, vips.InterestingCentre); err != nil {
			return nil, "", err
		}
		if image.HasAlpha() {
			if err = image.Flatten(&vips.Color{R: 250, G: 247, B: 242}); err != nil {
				return nil, "", err
			}
		}
		params := vips.NewJpegExportParams()
		params.Quality = 85
		params.StripMetadata = true
		b, _, err := image.ExportJpeg(params)
		return b, "image/jpeg", err
	}
	if err = image.ThumbnailWithSize(1800, 1800, vips.InterestingNone, vips.SizeDown); err != nil {
		return nil, "", err
	}
	params := vips.NewWebpExportParams()
	params.Quality = 82
	params.StripMetadata = true
	b, _, err := image.ExportWebp(params)
	return b, "image/webp", err
}

var (
	mediaIDPattern = regexp.MustCompile(`^[a-f0-9-]{36}$`)
	rangePattern   = regexp.MustCompile(`^bytes=(\d*)-(\d*)$`)
)

// thumbnailSize is the longest edge of gallery thumbnails, made on first request.
const thumbnailSize = 480

func (a *App) media(w http.ResponseWriter, r *http.Request) {
	preview := strings.HasPrefix(r.URL.Path, "/preview-image/")
	tenants := []string{}
	if !preview {
		for _, admin := range []bool{false, true} {
			if s := a.session(r, admin); s != nil {
				tenants = append(tenants, text(s["tenant_id"]))
			}
		}
		if len(tenants) == 0 {
			fail(401, "unauthorized", "Silakan buka undangan dahulu.")
		}
	}
	prefix := "/media/"
	if preview {
		prefix = "/preview-image/"
	}
	id := strings.TrimPrefix(r.URL.Path, prefix)
	if !mediaIDPattern.MatchString(id) {
		fail(404, "media_not_found", "Media tidak ditemukan.")
	}
	thumb := !preview && r.URL.Query().Get("size") == "thumb"
	var m map[string]any
	// Read only the size first; the bytes are fetched for the requested range alone.
	if preview {
		m = row(r.Context(), a.Pool, "SELECT mime,octet_length(data) AS size FROM wedding.media WHERE id=$1 AND slot='preview'", id)
	} else {
		m = row(r.Context(), a.Pool, "SELECT mime,octet_length(data) AS size,thumb IS NOT NULL AS has_thumb FROM wedding.media WHERE id=$1 AND tenant_id=ANY($2::uuid[])", id, tenants)
	}
	if m == nil {
		fail(404, "media_not_found", "Media tidak ditemukan.")
	}
	column := "data"
	if thumb && strings.HasPrefix(text(m["mime"]), "image/") {
		if m["has_thumb"] != true {
			a.makeThumbnail(r, id)
		}
		t := row(r.Context(), a.Pool, "SELECT octet_length(thumb) AS size FROM wedding.media WHERE id=$1", id)
		if t != nil && t["size"] != nil {
			column, m["size"], m["mime"] = "thumb", t["size"], "image/webp"
		}
	}
	// A media id changes whenever its slot is replaced, so the bytes behind one URL never change.
	etag := `"` + id + map[bool]string{true: "-thumb"}[column == "thumb"] + `"`
	if preview {
		w.Header().Set("Cache-Control", "public, max-age=86400")
	} else {
		w.Header().Set("Cache-Control", "private, max-age=31536000, immutable")
	}
	w.Header().Set("ETag", etag)
	if r.Header.Get("If-None-Match") == etag {
		w.WriteHeader(http.StatusNotModified)
		return
	}
	size := int64(number(m["size"]))
	start, end, status := int64(0), size-1, 200
	if raw := r.Header.Get("Range"); raw != "" {
		parts := rangePattern.FindStringSubmatch(raw)
		if parts == nil || (parts[1] == "" && parts[2] == "") {
			fail(416, "range", "Rentang tidak valid.")
		}
		parse := func(s string) int64 {
			n, err := strconv.ParseInt(s, 10, 64)
			if err != nil {
				fail(416, "range", "Rentang tidak valid.")
			}
			return n
		}
		if parts[1] != "" {
			start = parse(parts[1])
			if parts[2] != "" {
				end = min(end, parse(parts[2]))
			}
		} else {
			start = max(0, size-parse(parts[2]))
		}
		if start > end || start >= size {
			w.Header().Set("Content-Range", fmt.Sprintf("bytes */%d", size))
			fail(416, "range", "Rentang tidak valid.")
		}
		w.Header().Set("Content-Range", fmt.Sprintf("bytes %d-%d/%d", start, end, size))
		status = 206
	}
	var data []byte
	if r.Method != "HEAD" && size > 0 {
		// Postgres substring() on bytea is 1-based; read only the bytes this response sends.
		slice := row(r.Context(), a.Pool, "SELECT substring("+column+" FROM $2::int FOR $3::int) AS data FROM wedding.media WHERE id=$1", id, start+1, end-start+1)
		if slice == nil {
			fail(404, "media_not_found", "Media tidak ditemukan.")
		}
		data, _ = slice["data"].([]byte)
	}
	w.Header().Set("Content-Type", text(m["mime"]))
	w.Header().Set("Accept-Ranges", "bytes")
	w.Header().Set("Content-Length", fmt.Sprint(end-start+1))
	w.WriteHeader(status)
	if r.Method != "HEAD" {
		_, _ = w.Write(data)
	}
}

// makeThumbnail stores a small WebP next to an uploaded photo the first time it is asked for,
// so existing galleries need no backfill.
func (a *App) makeThumbnail(r *http.Request, id string) {
	m := row(r.Context(), a.Pool, "SELECT data FROM wedding.media WHERE id=$1 AND thumb IS NULL", id)
	if m == nil {
		return
	}
	thumb, err := thumbnail(m["data"].([]byte))
	if err != nil {
		return
	}
	exec(r.Context(), a.Pool, "UPDATE wedding.media SET thumb=$2 WHERE id=$1 AND thumb IS NULL", id, thumb)
}
func thumbnail(data []byte) ([]byte, error) {
	image, err := vips.LoadImageFromBuffer(data, vips.NewImportParams())
	if err != nil {
		return nil, err
	}
	defer image.Close()
	if err = image.ThumbnailWithSize(thumbnailSize, thumbnailSize, vips.InterestingNone, vips.SizeDown); err != nil {
		return nil, err
	}
	params := vips.NewWebpExportParams()
	params.Quality = 78
	params.StripMetadata = true
	b, _, err := image.ExportWebp(params)
	return b, err
}
