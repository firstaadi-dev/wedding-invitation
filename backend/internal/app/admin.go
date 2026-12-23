package app

import (
	"context"
	"fmt"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode"
)

const responseSelect = `SELECT attendance,guest_count AS "guestCount",message,updated_at AS "updatedAt" FROM wedding.responses WHERE guest_id=$1`
const deviceLimitSQL = `CASE WHEN g.unlimited OR s.value->>'deviceLimitEnabled'='false' THEN NULL ELSE COALESCE((s.value->>'deviceLimit')::integer,3) END`
const guestSelect = `SELECT g.id,g.name,g.display_name AS "displayName",g.phone,g.invitation_link AS link,g.active,g.unlimited,` + deviceLimitSQL + ` AS "deviceLimit",(EXTRACT(EPOCH FROM g.created_at)*1000)::float8 AS "createdAt",(SELECT count(*)::integer FROM wedding.devices d WHERE d.guest_id=g.id) AS "deviceCount",(EXTRACT(EPOCH FROM g.sent_at)*1000)::float8 AS "sentAt",CASE WHEN r.guest_id IS NULL THEN NULL ELSE json_build_object('attendance',r.attendance,'guestCount',r.guest_count,'message',r.message,'hidden',r.hidden,'updatedAt',r.updated_at) END AS response FROM wedding.guests g JOIN wedding.settings s ON s.tenant_id=g.tenant_id LEFT JOIN wedding.responses r ON r.guest_id=g.id`

// Keep this copy equal to frontend/whatsapp.js; the compatibility test checks both.
const DefaultWhatsappTemplate = `Yth. {nama},

Kami mengundang Bapak/Ibu/Saudara/i untuk hadir dalam pernikahan kami.

{tanggal}
{tempat}

Informasi acara dan konfirmasi kehadiran tersedia melalui undangan berikut:
{link}

Terima kasih atas doa restunya.`

func (a *App) content(ctx context.Context, q db, tenant string, admin bool) map[string]any {
	s := row(ctx, q, "SELECT value FROM wedding.settings WHERE tenant_id=$1", tenant)
	settings := map[string]any{}
	if s != nil {
		settings = s["value"].(map[string]any)
	}
	if admin {
		if settings["whatsappTemplate"] == nil {
			settings["whatsappTemplate"] = DefaultWhatsappTemplate
		}
	} else {
		delete(settings, "whatsappTemplate")
	}
	media := map[string]string{}
	for _, m := range rows(ctx, q, "SELECT slot,id FROM wedding.media WHERE tenant_id=$1", tenant) {
		prefix := "/media/"
		if m["slot"] == "preview" {
			prefix = "/preview-image/"
		}
		media[text(m["slot"])] = prefix + text(m["id"])
	}
	return map[string]any{"settings": settings, "media": media}
}
func (a *App) invitationLink(code string) string {
	return a.Config.Origin + "/u/" + code
}
func (a *App) guestLink(g map[string]any, publicID string) map[string]any {
	if g == nil {
		return nil
	}
	if code := storedGuestCode(text(g["link"])); code != "" {
		g["link"] = a.invitationLink(code)
		return g
	}
	link, err := url.Parse(text(g["link"]))
	g["link"] = nil
	if err == nil && match(`^[A-Za-z0-9_-]{43}$`, link.Fragment) {
		g["link"] = a.Config.Origin + "/" + publicID + "#" + link.Fragment
	}
	return g
}
func (a *App) guest(ctx context.Context, q db, id, tenant, publicID string) map[string]any {
	return a.guestLink(row(ctx, q, guestSelect+" WHERE g.id=$1 AND g.tenant_id=$2", id, tenant), publicID)
}
func revoke(ctx context.Context, q db, id string, clear bool) {
	exec(ctx, q, "UPDATE wedding.guests SET version=version+1 WHERE id=$1", id)
	exec(ctx, q, "DELETE FROM wedding.sessions WHERE guest_id=$1", id)
	exec(ctx, q, "DELETE FROM wedding.challenges WHERE guest_id=$1", id)
	if clear {
		exec(ctx, q, "DELETE FROM wedding.devices WHERE guest_id=$1", id)
	}
}

var (
	guestRoute      = regexp.MustCompile(`^/api/admin/guests/([a-f0-9-]{36})(?:/(link|devices|wish|sent))?$`)
	mediaRoute      = regexp.MustCompile(`^/api/admin/media/(groom|bride|gallery[1-9]|music|preview|qris)$`)
	phoneSeparators = regexp.MustCompile(`[\s()-]`)
	templateTokens  = regexp.MustCompile(`\{(?:nama|link|tanggal|tempat|jam_acara_[12])\}`)
)

// validDisplayName accepts an optional name shown to guests; empty means "use the CMS name".
func validDisplayName(v any) string {
	s, ok := v.(string)
	if !ok || length(strings.TrimSpace(s)) > 120 || match(`[\x00-\x1f]`, s) {
		fail(400, "display_name", "Nama tampilan maksimal 120 karakter.")
	}
	return strings.TrimSpace(s)
}
func validName(v any) string {
	s, ok := v.(string)
	if !ok || strings.TrimSpace(s) == "" || length(strings.TrimSpace(s)) > 120 || match(`[\x00-\x1f]`, s) {
		fail(400, "name", "Nama tamu harus berisi 1–120 karakter.")
	}
	return strings.TrimSpace(s)
}
func validPhone(v any) string {
	s, ok := v.(string)
	s = strings.Map(func(r rune) rune {
		if (unicode.IsSpace(r) && r != '\u0085') || r == '\ufeff' {
			return ' '
		}
		return r
	}, s)
	if !ok || length(s) > 40 || !match(`^\+?[0-9\s()-]*$`, strings.TrimSpace(s)) {
		fail(400, "phone", "Nomor telepon tidak valid. Gunakan 08…, 62…, atau +kode negara.")
	}
	phone := phoneSeparators.ReplaceAllString(s, "")
	phone = strings.TrimPrefix(phone, "+")
	if strings.TrimSpace(s) != "" && phone == "" {
		fail(400, "phone", "Nomor telepon harus berisi digit.")
	}
	if strings.HasPrefix(phone, "0") {
		phone = "62" + phone[1:]
	}
	if phone != "" && !match(`^[1-9][0-9]{7,14}$`, phone) {
		fail(400, "phone", "Nomor telepon harus berisi 8–15 digit dalam format internasional.")
	}
	return phone
}
func validMap(v any) bool {
	s, ok := v.(string)
	s = strings.Map(func(r rune) rune {
		if (unicode.IsSpace(r) && r != '\u0085') || r == '\ufeff' {
			return ' '
		}
		return r
	}, s)
	if !ok || length(s) > 4096 {
		return false
	}
	if s == "" {
		return true
	}
	u, err := url.Parse(s)
	return err == nil && u.Scheme == "https" && u.Host == "www.google.com" && u.User == nil && strings.HasPrefix(u.Path, "/maps/embed")
}
func validateSettings(v map[string]any) {
	only(v, "partnerOneName", "partnerTwoName", "partnerOneFather", "partnerOneMother", "partnerTwoFather", "partnerTwoMother", "giftEnabled", "giftDisplay", "giftAccounts", "ceremonyTitle", "receptionTitle", "ceremonyTime", "receptionTime", "countdownTime", "countdownDate", "eventDate", "ceremonyDate", "receptionDate", "venueName", "ceremonyVenue", "receptionVenue", "mapEmbedUrl", "whatsappTemplate", "linkPreviewTitle", "linkPreviewDescription", "deviceLimitEnabled", "deviceLimit", "galleryLayout", "fadeInMode", "fadeInSections", "hostWhatsapp", "timeZone", "linkPreviewMode", "theme", "verseMode", "verseOriginal", "verseText", "verseSource", "verseMeaning")
	if raw, exists := v["fadeInMode"]; exists && raw != "disabled" && raw != "once" && raw != "repeat" {
		fail(400, "fade_in_mode", "Pilih efek fade-in yang valid.")
	}
	if raw, exists := v["fadeInSections"]; exists {
		sections, ok := raw.(map[string]any)
		if !ok {
			fail(400, "fade_in_sections", "Pengaturan fade-in per section tidak valid.")
		}
		only(sections, "sampul", "ayat", "mempelai", "acara", "lokasi", "galeri", "sumbangan", "konfirmasi", "penutup")
		for _, rawConfig := range sections {
			config, ok := rawConfig.(map[string]any)
			if !ok {
				fail(400, "fade_in_sections", "Pengaturan fade-in per section tidak valid.")
			}
			only(config, "mode", "animation", "duration")
			if raw, exists := config["mode"]; exists && raw != "disabled" && raw != "once" && raw != "repeat" {
				fail(400, "fade_in_sections", "Pilih mode fade-in yang valid.")
			}
			if raw, exists := config["animation"]; exists && raw != "alternate" && raw != "fade" && raw != "up" && raw != "down" && raw != "left" && raw != "right" && raw != "zoom" && raw != "arch" && raw != "curtain" && raw != "unfold" && raw != "focus" && raw != "layered" && raw != "fan" && raw != "ink" && raw != "botanical" && raw != "depth" {
				fail(400, "fade_in_sections", "Pilih animasi fade-in yang valid.")
			}
			if raw, exists := config["duration"]; exists {
				duration, ok := raw.(float64)
				if !ok || !(duration >= 0.1 && duration <= 10) {
					fail(400, "fade_in_sections", "Durasi fade-in harus 0,1–10 detik.")
				}
			}
		}
	}
	if raw, exists := v["theme"]; exists && raw != "joglo" && raw != "malam" && raw != "marun" && raw != "putih" {
		fail(400, "theme", "Pilih tema undangan yang tersedia.")
	}
	if raw, exists := v["verseMode"]; exists && raw != "quran" && raw != "custom" && raw != "hidden" {
		fail(400, "verse_mode", "Pilih ayat bawaan, kutipan sendiri, atau sembunyikan.")
	}
	// Multi-line text is allowed in the quote; other control characters are not.
	for key, max := range map[string]int{"verseOriginal": 600, "verseText": 600, "verseSource": 120, "verseMeaning": 600} {
		if raw, exists := v[key]; exists {
			s, ok := raw.(string)
			if !ok || length(strings.TrimSpace(s)) > max || match(`[\x00-\x09\x0b-\x1f]`, s) {
				fail(400, "verse", fmt.Sprintf("Teks kutipan maksimal %d karakter.", max))
			}
			v[key] = strings.TrimSpace(s)
		}
	}
	if v["verseMode"] == "custom" {
		if text, _ := v["verseText"].(string); text == "" {
			fail(400, "verse", "Isi teks kutipan, atau pilih ayat bawaan.")
		}
	}
	if raw, exists := v["linkPreviewMode"]; exists && raw != "full" && raw != "private" {
		fail(400, "link_preview_mode", "Pilih pratinjau lengkap atau privat.")
	}
	if raw, exists := v["hostWhatsapp"]; exists {
		v["hostWhatsapp"] = validPhone(raw)
	}
	if raw, exists := v["timeZone"]; exists && raw != "Asia/Jakarta" && raw != "Asia/Makassar" && raw != "Asia/Jayapura" {
		fail(400, "time_zone", "Pilih zona waktu WIB, WITA, atau WIT.")
	}
	if raw, exists := v["galleryLayout"]; exists && raw != "8" && raw != "9" {
		fail(400, "gallery_layout", "Pilih tampilan galeri 8 atau 9 foto.")
	}
	if raw, exists := v["deviceLimitEnabled"]; exists && raw != "true" && raw != "false" {
		fail(400, "device_limit_enabled", "Pengaturan batas browser tidak valid.")
	}
	if raw, exists := v["deviceLimit"]; exists {
		s, ok := raw.(string)
		n, err := strconv.ParseInt(s, 10, 32)
		if !ok || !match(`^[1-9][0-9]{0,9}$`, s) || err != nil || n < 1 {
			fail(400, "device_limit", "Batas browser harus bilangan bulat 1–2147483647.")
		}
	}
	if raw, exists := v["whatsappTemplate"]; exists {
		s, ok := raw.(string)
		unknown := templateTokens.ReplaceAllString(s, "")
		if !ok || strings.TrimSpace(s) == "" || length(s) > 4000 || !strings.Contains(s, "{link}") || match(`\{([^{}]+)\}`, unknown) {
			fail(400, "whatsapp_template", "Pesan maksimal 4000 karakter, wajib memuat {link}, dan hanya mendukung {nama}, {link}, {tanggal}, {tempat}, {jam_acara_1}, serta {jam_acara_2}.")
		}
	}
	for key, max := range map[string]int{"linkPreviewTitle": 120, "linkPreviewDescription": 300} {
		if raw, exists := v[key]; exists {
			s, ok := raw.(string)
			if !ok || length(s) > max {
				fail(400, "link_preview", fmt.Sprintf("Teks pratinjau maksimal %d karakter.", max))
			}
			v[key] = strings.TrimSpace(s)
		}
	}
	for _, key := range []string{"ceremonyTime", "receptionTime"} {
		if raw, exists := v[key]; exists {
			s, ok := raw.(string)
			if !ok || length(s) > 80 {
				fail(400, "time", "Waktu tidak valid.")
			}
		}
	}
	for _, key := range []string{"eventDate", "ceremonyDate", "receptionDate", "countdownDate"} {
		if raw, exists := v[key]; exists {
			s, ok := raw.(string)
			date, err := time.Parse("2006-01-02", s)
			if !ok || (s != "" && (err != nil || date.Format("2006-01-02") != s)) {
				fail(400, "event_date", "Tanggal acara tidak valid. Gunakan format YYYY-MM-DD.")
			}
		}
	}
	for _, key := range []string{"venueName", "ceremonyVenue", "receptionVenue"} {
		if raw, exists := v[key]; exists {
			s, ok := raw.(string)
			if !ok || length(strings.TrimSpace(s)) > 160 || match(`[\x00-\x1f]`, s) {
				fail(400, "venue_name", "Nama tempat maksimal 160 karakter.")
			}
			v[key] = strings.TrimSpace(s)
		}
	}
	for _, key := range []string{"ceremonyTitle", "receptionTitle"} {
		if raw, exists := v[key]; exists {
			s, ok := raw.(string)
			if !ok || length(s) > 80 {
				fail(400, "event_title", "Nama acara maksimal 80 karakter.")
			}
			v[key] = strings.TrimSpace(s)
		}
	}
	for _, key := range []string{"partnerOneName", "partnerTwoName", "partnerOneFather", "partnerOneMother", "partnerTwoFather", "partnerTwoMother"} {
		if raw, exists := v[key]; exists {
			s, ok := raw.(string)
			if !ok || length(strings.TrimSpace(s)) > 120 || match(`[\x00-\x1f]`, s) {
				fail(400, "partner_name", "Nama maksimal 120 karakter.")
			}
			v[key] = strings.TrimSpace(s)
		}
	}
	if raw, exists := v["giftEnabled"]; exists {
		if raw != "true" && raw != "false" {
			fail(400, "gift_enabled", "Pengaturan hadiah tidak valid.")
		}
	}
	if raw, exists := v["giftDisplay"]; exists && raw != "collapsed" && raw != "open" {
		fail(400, "gift_display", "Pilih tampilan hadiah yang valid.")
	}
	if raw, exists := v["giftAccounts"]; exists {
		accounts, ok := raw.([]any)
		if !ok || len(accounts) > 10 {
			fail(400, "gift_accounts", "Maksimal 10 rekening atau alamat pengiriman dengan format yang valid.")
		}
		for i, rawAccount := range accounts {
			account, ok := rawAccount.(map[string]any)
			if !ok {
				fail(400, "gift_accounts", "Nama bank, nomor rekening, atau nama pemilik tidak valid.")
			}
			kind, hasType := account["type"].(string)
			if _, exists := account["type"]; exists && !hasType {
				fail(400, "gift_accounts", "Pilih rekening atau alamat pengiriman.")
			}
			if _, exists := account["type"]; !exists { // Existing account entries predate the type field.
				kind = "account"
			}
			switch kind {
			case "account":
				for key := range account {
					if key != "type" && key != "bank" && key != "number" && key != "owner" {
						fail(400, "gift_accounts", "Data rekening tidak valid.")
					}
				}
				bank, bankOK := account["bank"].(string)
				number, numberOK := account["number"].(string)
				owner, ownerOK := account["owner"].(string)
				if (len(account) != 3 && len(account) != 4) || !bankOK || !numberOK || !ownerOK {
					fail(400, "gift_accounts", "Nama bank, nomor rekening, atau nama pemilik tidak valid.")
				}
				bank, number, owner = strings.TrimSpace(bank), strings.TrimSpace(number), strings.TrimSpace(owner)
				if bank == "" || length(bank) > 80 || number == "" || length(number) > 40 || !match(`^[0-9 ]+$`, number) || strings.ReplaceAll(number, " ", "") == "" || owner == "" || length(owner) > 120 || match(`[\x00-\x1f]`, bank+number+owner) {
					fail(400, "gift_accounts", "Nama bank, nomor rekening, atau nama pemilik tidak valid.")
				}
				accounts[i] = map[string]any{"type": "account", "bank": bank, "number": number, "owner": owner}
			case "address":
				for key := range account {
					if key != "type" && key != "recipient" && key != "address" && key != "phone" {
						fail(400, "gift_accounts", "Data alamat tidak valid.")
					}
				}
				recipient, recipientOK := account["recipient"].(string)
				address, addressOK := account["address"].(string)
				phone, phoneOK := account["phone"].(string)
				if !phoneOK && account["phone"] == nil {
					phone, phoneOK = "", true
				}
				if (len(account) != 3 && len(account) != 4) || !recipientOK || !addressOK || !phoneOK {
					fail(400, "gift_accounts", "Penerima dan alamat pengiriman wajib diisi.")
				}
				recipient, address, phone = strings.TrimSpace(recipient), strings.TrimSpace(address), strings.TrimSpace(phone)
				if recipient == "" || length(recipient) > 120 || address == "" || length(address) > 1000 || match(`[\x00-\x08\x0b\x0c\x0e-\x1f]`, recipient+address+phone) || length(phone) > 40 {
					fail(400, "gift_accounts", "Penerima, alamat pengiriman, atau nomor kontak tidak valid.")
				}
				accounts[i] = map[string]any{"type": "address", "recipient": recipient, "address": address, "phone": phone}
			default:
				fail(400, "gift_accounts", "Pilih rekening atau alamat pengiriman.")
			}
		}
		v["giftAccounts"] = accounts
	}
	if raw, exists := v["countdownTime"]; exists {
		s, ok := raw.(string)
		if !ok || !match(`^(?:|(?:[01]\d|2[0-3]):[0-5]\d)$`, s) {
			fail(400, "countdown_time", "Waktu tujuan hitung mundur tidak valid. Gunakan format 24 jam, misalnya 09:00.")
		}
	}
	if raw, exists := v["mapEmbedUrl"]; exists && !validMap(raw) {
		fail(400, "map_url", "Gunakan URL embed resmi Google Maps.")
	}
}
func (a *App) admin(w http.ResponseWriter, r *http.Request) {
	path, method, ctx := r.URL.Path, r.Method, r.Context()
	s := a.authorized(r, true, method != "GET" && method != "HEAD")
	tenant := text(s["tenant_id"])
	a.limited(w, r, "admin", 120, 60)
	if path == "/api/admin/session" && method == "GET" {
		jsonResponse(w, 200, map[string]any{"csrf": s["csrf"], "account": a.account(s)})
		return
	}
	if path == "/api/admin/logout" && method == "POST" {
		exec(ctx, a.Pool, "DELETE FROM wedding.sessions WHERE token_hash=$1", s["token_hash"])
		a.cookie(w, "wedding_admin", "", 0)
		jsonResponse(w, 200, map[string]bool{"ok": true})
		return
	}
	if path == "/api/admin/guests" {
		if method == "GET" {
			guests := rows(ctx, a.Pool, guestSelect+" WHERE g.tenant_id=$1 ORDER BY g.created_at DESC", tenant)
			for _, g := range guests {
				a.guestLink(g, text(s["public_id"]))
			}
			jsonResponse(w, 200, guests)
			return
		}
		if method == "POST" {
			_, v := body(w, r, 8192, false)
			only(v, "name", "phone", "displayName")
			name := validName(v["name"])
			displayName := ""
			if raw, exists := v["displayName"]; exists {
				displayName = validDisplayName(raw)
			}
			phone, exists := v["phone"]
			if !exists {
				phone = ""
			}
			id, token := uuid(), guestCode()
			link := a.invitationLink(token)
			exec(ctx, a.Pool, "INSERT INTO wedding.guests(id,name,display_name,phone,token_hash,invitation_link,tenant_id) VALUES($1,$2,$3,$4,$5,$6,$7)", id, name, displayName, validPhone(phone), hash(token), link, tenant)
			jsonResponse(w, 201, map[string]any{"guest": a.guest(ctx, a.Pool, id, tenant, text(s["public_id"])), "link": link})
			return
		}
	}
	if path == "/api/admin/guests/batch" && method == "POST" {
		jsonResponse(w, 201, a.createGuests(w, r, tenant))
		return
	}
	if path == "/api/admin/guests/bulk" && method == "POST" {
		jsonResponse(w, 200, a.bulkGuests(w, r, tenant))
		return
	}
	m := guestRoute.FindStringSubmatch(path)
	if m != nil {
		id, action := m[1], m[2]
		result := a.transaction(ctx, func(q db) any {
			if row(ctx, q, "SELECT id FROM wedding.guests WHERE id=$1 AND tenant_id=$2 FOR UPDATE", id, tenant) == nil {
				fail(404, "guest_not_found", "Tamu tidak ditemukan.")
			}
			if action == "" && method == "PATCH" {
				_, v := body(w, r, 8192, false)
				only(v, "name", "displayName", "phone", "active", "unlimited")
				if len(v) == 0 {
					fail(400, "invalid_field", "Isi nama, nomor telepon atau status.")
				}
				if value, ok := v["name"]; ok {
					exec(ctx, q, "UPDATE wedding.guests SET name=$2 WHERE id=$1", id, validName(value))
				}
				if value, ok := v["displayName"]; ok {
					exec(ctx, q, "UPDATE wedding.guests SET display_name=$2 WHERE id=$1", id, validDisplayName(value))
				}
				if value, ok := v["phone"]; ok {
					exec(ctx, q, "UPDATE wedding.guests SET phone=$2 WHERE id=$1", id, validPhone(value))
				}
				if value, exists := v["unlimited"]; exists {
					unlimited, ok := value.(bool)
					if !ok {
						fail(400, "unlimited", "Pengaturan tanpa limit tidak valid.")
					}
					exec(ctx, q, "UPDATE wedding.guests SET unlimited=$2 WHERE id=$1", id, unlimited)
				}
				if value, exists := v["active"]; exists {
					active, ok := value.(bool)
					if !ok {
						fail(400, "active", "Status tidak valid.")
					}
					n := 0
					if active {
						n = 1
					}
					exec(ctx, q, "UPDATE wedding.guests SET active=$2 WHERE id=$1", id, n)
					if !active {
						revoke(ctx, q, id, false)
					}
				}
				return a.guest(ctx, q, id, tenant, text(s["public_id"]))
			}
			if action == "" && method == "DELETE" {
				exec(ctx, q, "DELETE FROM wedding.guests WHERE id=$1", id)
				return map[string]bool{"ok": true}
			}
			if action == "devices" && method == "DELETE" {
				revoke(ctx, q, id, true)
				return map[string]bool{"ok": true}
			}
			if action == "wish" && method == "PATCH" {
				_, v := body(w, r, 1024, false)
				only(v, "hidden")
				hidden, ok := v["hidden"].(bool)
				if !ok {
					fail(400, "hidden", "Pilih tampilkan atau sembunyikan ucapan.")
				}
				if exec(ctx, q, "UPDATE wedding.responses SET hidden=$2 WHERE guest_id=$1", id, hidden).RowsAffected() == 0 {
					fail(404, "response_not_found", "Tamu ini belum mengirim ucapan.")
				}
				return a.guest(ctx, q, id, tenant, text(s["public_id"]))
			}
			if action == "sent" && method == "PATCH" {
				_, v := body(w, r, 1024, false)
				only(v, "sent")
				sent, ok := v["sent"].(bool)
				if !ok {
					fail(400, "sent", "Status kirim tidak valid.")
				}
				exec(ctx, q, "UPDATE wedding.guests SET sent_at=CASE WHEN $2 THEN now() END WHERE id=$1", id, sent)
				return a.guest(ctx, q, id, tenant, text(s["public_id"]))
			}
			if action == "link" && method == "POST" {
				token := guestCode()
				revoke(ctx, q, id, true)
				link := a.invitationLink(token)
				// A new link has not been sent to anyone yet.
				exec(ctx, q, "UPDATE wedding.guests SET token_hash=$2,invitation_link=$3,sent_at=NULL WHERE id=$1", id, hash(token), link)
				return map[string]any{"guest": a.guest(ctx, q, id, tenant, text(s["public_id"])), "link": link}
			}
			fail(404, "not_found", "Halaman tidak ditemukan.")
			return nil
		})
		jsonResponse(w, 200, result)
		return
	}
	if path == "/api/admin/content" {
		if method == "GET" {
			jsonResponse(w, 200, a.content(ctx, a.Pool, tenant, true))
			return
		}
		if method == "PUT" {
			_, v := body(w, r, 32768, false)
			validateSettings(v)
			exec(ctx, a.Pool, "UPDATE wedding.settings SET value=value || $1::jsonb WHERE tenant_id=$2", v, tenant)
			jsonResponse(w, 200, a.content(ctx, a.Pool, tenant, true))
			return
		}
	}
	m = mediaRoute.FindStringSubmatch(path)
	if m != nil && (method == "PUT" || method == "DELETE") {
		slot := m[1]
		if method == "DELETE" {
			exec(ctx, a.Pool, "DELETE FROM wedding.media WHERE slot=$1 AND tenant_id=$2", slot, tenant)
		} else {
			limit := int64(12 * 1024 * 1024)
			if slot == "music" {
				limit = maxAudioBytes
			}
			data, _ := body(w, r, limit, true)
			mime := r.Header.Get("Content-Type")
			if slot == "music" {
				data = processAudio(ctx, data, mime)
				mime = "audio/mpeg"
			} else {
				if mime != "image/jpeg" && mime != "image/png" && mime != "image/webp" {
					fail(415, "media_type", "Gunakan JPG, PNG atau WebP.")
				}
				var err error
				data, mime, err = processImage(data, slot == "preview")
				if err != nil {
					fail(415, "invalid_image", "Foto tidak dapat dibaca. Gunakan JPG, PNG atau WebP yang valid.")
				}
			}
			// shortcut: small media slots live in Postgres; move blobs to object storage for a large gallery.
			exec(ctx, a.Pool, `INSERT INTO wedding.media(slot,id,mime,data,tenant_id) VALUES($1,$2,$3,$4,$5) ON CONFLICT(tenant_id,slot) DO UPDATE SET id=EXCLUDED.id,mime=EXCLUDED.mime,data=EXCLUDED.data,thumb=NULL`, slot, uuid(), mime, data, tenant)
		}
		jsonResponse(w, 200, a.content(ctx, a.Pool, tenant, true))
		return
	}
	fail(404, "not_found", "Halaman tidak ditemukan.")
}

// maxGuestBatch matches the CMS import limit, so one Excel file is one request per chunk.
const maxGuestBatch = 1000

var guestIDPattern = regexp.MustCompile(`^[a-f0-9-]{36}$`)

// createGuests adds many guests in one transaction. One request counts once
// against the admin rate limit, so a large import no longer stops at 429.
func (a *App) createGuests(w http.ResponseWriter, r *http.Request, tenant string) map[string]any {
	_, v := body(w, r, 512*1024, false)
	only(v, "guests")
	list, ok := v["guests"].([]any)
	if !ok || len(list) == 0 || len(list) > maxGuestBatch {
		fail(400, "guests", fmt.Sprintf("Kirim 1–%d tamu per permintaan.", maxGuestBatch))
	}
	type newGuest struct{ name, phone string }
	guests := make([]newGuest, 0, len(list))
	for _, raw := range list {
		g, ok := raw.(map[string]any)
		if !ok {
			fail(400, "guests", "Data tamu tidak valid.")
		}
		only(g, "name", "phone")
		phone, exists := g["phone"]
		if !exists || phone == nil {
			phone = ""
		}
		guests = append(guests, newGuest{validName(g["name"]), validPhone(phone)})
	}
	ctx := r.Context()
	a.transaction(ctx, func(q db) any {
		for _, g := range guests {
			token := guestCode()
			exec(ctx, q, "INSERT INTO wedding.guests(id,name,phone,token_hash,invitation_link,tenant_id) VALUES($1,$2,$3,$4,$5,$6)", uuid(), g.name, g.phone, hash(token), a.invitationLink(token), tenant)
		}
		return nil
	})
	return map[string]any{"created": len(guests)}
}

// bulkGuests applies one action to many selected guests atomically.
func (a *App) bulkGuests(w http.ResponseWriter, r *http.Request, tenant string) map[string]any {
	_, v := body(w, r, 128*1024, false)
	only(v, "ids", "action")
	action := text(v["action"])
	if action != "devices" && action != "activate" && action != "deactivate" && action != "delete" {
		fail(400, "action", "Aksi tidak dikenal.")
	}
	list, ok := v["ids"].([]any)
	if !ok || len(list) == 0 || len(list) > maxGuestBatch {
		fail(400, "ids", fmt.Sprintf("Pilih 1–%d tamu.", maxGuestBatch))
	}
	seen := map[string]bool{}
	ids := make([]string, 0, len(list))
	for _, raw := range list {
		id, ok := raw.(string)
		if !ok || !guestIDPattern.MatchString(id) {
			fail(400, "ids", "Daftar tamu tidak valid.")
		}
		if !seen[id] {
			seen[id] = true
			ids = append(ids, id)
		}
	}
	ctx := r.Context()
	a.transaction(ctx, func(q db) any {
		found := rows(ctx, q, "SELECT id FROM wedding.guests WHERE tenant_id=$1 AND id=ANY($2::text[]) FOR UPDATE", tenant, ids)
		if len(found) != len(ids) {
			fail(404, "guest_not_found", "Sebagian tamu tidak ditemukan. Muat ulang daftar tamu lalu coba lagi.")
		}
		switch action {
		case "delete":
			exec(ctx, q, "DELETE FROM wedding.guests WHERE tenant_id=$1 AND id=ANY($2::text[])", tenant, ids)
		case "activate":
			exec(ctx, q, "UPDATE wedding.guests SET active=1 WHERE tenant_id=$1 AND id=ANY($2::text[])", tenant, ids)
		case "deactivate", "devices":
			// Same effect as revoke(): bump the version and drop sessions and pending challenges.
			if action == "deactivate" {
				exec(ctx, q, "UPDATE wedding.guests SET active=0,version=version+1 WHERE tenant_id=$1 AND id=ANY($2::text[])", tenant, ids)
			} else {
				exec(ctx, q, "UPDATE wedding.guests SET version=version+1 WHERE tenant_id=$1 AND id=ANY($2::text[])", tenant, ids)
				exec(ctx, q, "DELETE FROM wedding.devices WHERE guest_id=ANY($1::text[])", ids)
			}
			exec(ctx, q, "DELETE FROM wedding.sessions WHERE guest_id=ANY($1::text[])", ids)
			exec(ctx, q, "DELETE FROM wedding.challenges WHERE guest_id=ANY($1::text[])", ids)
		}
		return nil
	})
	return map[string]any{"ok": true, "count": len(ids)}
}
