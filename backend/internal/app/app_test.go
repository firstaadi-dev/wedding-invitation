package app

import (
	"bytes"
	"encoding/json"
	"errors"
	"github.com/jackc/pgx/v5/pgconn"
	"log"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"
)

func rejects(t *testing.T, fn func(), status int) {
	t.Helper()
	defer func() {
		e, ok := recover().(apiError)
		if !ok || e.Status != status {
			t.Errorf("expected HTTP %d, got %#v", status, e)
		}
	}()
	fn()
	t.Fatal("expected rejection")
}
func TestPasswordCompatibility(t *testing.T) {
	// Node crypto.scrypt uses N=16384, r=8, p=1 and the ASCII hex salt.
	encoded := "0123456789abcdef0123456789abcdef:2a6389fa6e25b6b6825dbdc48b528f1ea4664b8f414aaaca42c308771a248049d7ae5077d8c02cac2f5956664a51ea802e02f798daa62c6151aded48d87346cc"
	if !passwordMatches("legacy-password", encoded) || passwordMatches("wrong-password", encoded) {
		t.Fatal("legacy scrypt mismatch")
	}
	hash, err := PasswordHash("a-new-password")
	if err != nil || !passwordMatches("a-new-password", hash) {
		t.Fatal("password hash does not round trip")
	}
}
func TestFingerprintRejectsForgedEvents(t *testing.T) {
	now := time.Now()
	base := map[string]any{"event_id": "event", "linked_id": "challenge", "url": "https://invitation.example/", "timestamp": float64(now.UnixMilli()), "identification": map[string]any{"visitor_id": "visitor"}}
	if verifiedVisitor(base, "event", "challenge", "https://invitation.example", now) != "visitor" {
		t.Fatal("valid fixture rejected")
	}
	for key, value := range map[string]any{"event_id": "forged", "linked_id": "other", "url": "https://attacker.example/", "timestamp": float64(now.Add(-301 * time.Second).UnixMilli()), "identification": map[string]any{}, "tampering": true, "replayed": true, "bot": "detected", "rule_action": "deny"} {
		t.Run(key, func(t *testing.T) {
			event := map[string]any{}
			for k, v := range base {
				event[k] = v
			}
			event[key] = value
			rejects(t, func() { verifiedVisitor(event, "event", "challenge", "https://invitation.example", now) }, 403)
		})
	}
	rejects(t, func() {
		event := map[string]any{}
		for k, v := range base {
			event[k] = v
		}
		event["timestamp"] = float64(now.Add(11 * time.Second).UnixMilli())
		verifiedVisitor(event, "event", "challenge", "https://invitation.example", now)
	}, 403)
}
func TestProxyTrust(t *testing.T) {
	for _, tc := range []struct {
		production, trust bool
		forwarded, want   string
	}{{true, true, "198.51.100.1", "198.51.100.1"}, {true, true, "198.51.100.1, 203.0.113.2", "203.0.113.2"}, {true, true, "", "127.0.0.1"}, {true, false, "198.51.100.1", "127.0.0.1"}, {false, true, "198.51.100.1", "127.0.0.1"}} {
		r := httptest.NewRequest("GET", "/", nil)
		r.RemoteAddr = "127.0.0.1:1234"
		r.Header.Set("X-Forwarded-For", tc.forwarded)
		if got := clientIP(r, Config{Production: tc.production, TrustProxy: tc.trust}); got != tc.want {
			t.Errorf("got %s want %s", got, tc.want)
		}
	}
}
func TestValidation(t *testing.T) {
	if validPhone("0812\u00a03456\u20097890") != "6281234567890" {
		t.Fatal("Unicode phone whitespace must match the legacy JS validator")
	}
	if validPhone("0812 3456-7890") != "6281234567890" || validPhone("+1 (202) 555-0101") != "12025550101" {
		t.Fatal("phone normalization")
	}
	for _, phone := range []any{nil, 42, "+", "()", "abc", "123"} {
		rejects(t, func() { validPhone(phone) }, 400)
	}
	for _, url := range []any{nil, "https://attacker.example/maps/embed", "https://www.google.com@attacker.example/maps/embed"} {
		if validMap(url) {
			t.Fatal("unsafe map accepted")
		}
	}
	rejects(t, func() { validateSettings(map[string]any{"whatsappTemplate": "{link} {unknown}"}) }, 400)
	validateSettings(map[string]any{"eventDate": "2027-01-09", "venueName": "  Gedung Baru  ", "whatsappTemplate": "{tanggal} · {tempat} · {link}"})
	rejects(t, func() { validateSettings(map[string]any{"eventDate": "2027-02-30"}) }, 400)
	rejects(t, func() { validateSettings(map[string]any{"eventDate": 20270109}) }, 400)
	rejects(t, func() { validateSettings(map[string]any{"venueName": strings.Repeat("x", 161)}) }, 400)
	rejects(t, func() { validateSettings(map[string]any{"tenant_id": "other"}) }, 400)
}

func TestFadeInMode(t *testing.T) {
	validateSettings(map[string]any{})
	for _, mode := range []string{"disabled", "once", "repeat"} {
		validateSettings(map[string]any{"fadeInMode": mode})
	}
	for _, mode := range []any{"", "always", 1, nil, true, []any{"once"}, map[string]any{"mode": "once"}} {
		rejects(t, func() { validateSettings(map[string]any{"fadeInMode": mode}) }, 400)
	}
}

func TestSectionFadeIn(t *testing.T) {
	for _, animation := range []string{"alternate", "fade", "up", "down", "left", "right", "zoom", "arch", "curtain", "unfold", "focus", "layered", "fan", "ink", "botanical", "depth"} {
		for _, duration := range []float64{0.1, 2, 10} {
			validateSettings(map[string]any{"fadeInSections": map[string]any{"mempelai": map[string]any{"mode": "repeat", "animation": animation, "duration": duration}}})
		}
	}
	validateSettings(map[string]any{"fadeInSections": map[string]any{}})
	for _, value := range []any{nil, "once", []any{}, map[string]any{"unknown": map[string]any{}}, map[string]any{"mempelai": nil}} {
		rejects(t, func() { validateSettings(map[string]any{"fadeInSections": value}) }, 400)
	}
	for _, config := range []map[string]any{
		{"mode": "always"}, {"mode": nil}, {"animation": "spin"}, {"animation": true}, {"unknown": "x"},
		{"duration": 0.0}, {"duration": 0.09}, {"duration": 10.1}, {"duration": "2"}, {"duration": nil},
	} {
		rejects(t, func() { validateSettings(map[string]any{"fadeInSections": map[string]any{"mempelai": config}}) }, 400)
	}
}

func TestGiftDisplay(t *testing.T) {
	validateSettings(map[string]any{})
	for _, display := range []string{"collapsed", "open"} {
		validateSettings(map[string]any{"giftDisplay": display})
	}
	for _, display := range []any{"", "always", 1, nil, true, []any{"open"}, map[string]any{"display": "open"}} {
		rejects(t, func() { validateSettings(map[string]any{"giftDisplay": display}) }, 400)
	}
}

func TestGalleryLayout(t *testing.T) {
	validateSettings(map[string]any{})
	for _, layout := range []string{"8", "9"} {
		validateSettings(map[string]any{"galleryLayout": layout})
	}
	for _, layout := range []any{"", "7", "10", 8, 9, nil, true, []any{"8"}, map[string]any{"layout": "8"}} {
		rejects(t, func() { validateSettings(map[string]any{"galleryLayout": layout}) }, 400)
	}
}

func TestMessageTokensAndSeparateEventDates(t *testing.T) {
	validateSettings(map[string]any{"whatsappTemplate": "{nama} {link} {tanggal} {tempat} {jam_acara_1} {jam_acara_2}"})
	for _, key := range []string{"ceremonyDate", "receptionDate", "countdownDate"} {
		validateSettings(map[string]any{key: "2027-01-09"})
		validateSettings(map[string]any{key: ""})
		for _, value := range []any{"2027-02-30", "2027-13-01", 20270109, nil} {
			rejects(t, func() { validateSettings(map[string]any{key: value}) }, 400)
		}
	}
	for _, key := range []string{"ceremonyVenue", "receptionVenue"} {
		data := map[string]any{key: " Gedung Baru "}
		validateSettings(data)
		if data[key] != "Gedung Baru" {
			t.Fatal("venue was not trimmed")
		}
		rejects(t, func() { validateSettings(map[string]any{key: strings.Repeat("x", 161)}) }, 400)
	}
	rejects(t, func() { validateSettings(map[string]any{"whatsappTemplate": "{link} {tanggal_acara_3}"}) }, 400)
}

func TestMetadataFallbacksHandleEmptyNamesAndCustomEventDate(t *testing.T) {
	if firstWord("  \t", "Mempelai Pertama") != "Mempelai Pertama" || firstWord("Talitha Syahda", "Other") != "Talitha" {
		t.Fatal("metadata title fallback did not select a safe first word")
	}
	if got := eventDateLabel("2026-11-22"); got != "Minggu, 22 November 2026" {
		t.Fatalf("unexpected Indonesian event date: %q", got)
	}
	if got := eventDateLabel("invalid"); got != "Tanggal akan diinformasikan" {
		t.Fatalf("invalid stored date did not use the legacy default: %q", got)
	}
}
func TestBodyBoundaries(t *testing.T) {
	for _, tc := range []struct {
		body, mime string
		status     int
	}{{"[]", "application/json", 400}, {"null", "application/json", 400}, {"{} {}", "application/json", 400}, {"{}", "text/plain", 415}, {strings.Repeat("x", 9000), "application/json", 413}} {
		r := httptest.NewRequest("POST", "/", strings.NewReader(tc.body))
		r.Header.Set("Content-Type", tc.mime)
		rejects(t, func() { body(httptest.NewRecorder(), r, 8192, false) }, tc.status)
	}
}

func TestSeparateDashboardAndInvitationOrigins(t *testing.T) {
	a, err := New(nil, Config{Origin: "https://invitation.example", CMSOrigin: "https://dashboard.example", Production: true})
	if err != nil {
		t.Fatal(err)
	}
	if a.mutationOrigin("/api/admin/login") != "https://dashboard.example" || a.mutationOrigin("/api/response") != "https://invitation.example" || a.mutationOrigin("/api/access/verify") != "https://invitation.example" {
		t.Fatal("unexpected mutation origin")
	}
	if _, err = New(nil, Config{Origin: "https://invitation.example", CMSOrigin: "http://dashboard.example", Production: true}); err == nil {
		t.Fatal("insecure production CMS origin accepted")
	}
}
func TestStoredLinksUseOpaqueInvitationURLWithoutRotatingSecret(t *testing.T) {
	a, err := New(nil, Config{Origin: "https://invitation.example"})
	if err != nil {
		t.Fatal(err)
	}
	id := "d291b953-df84-463b-8319-80aff739c16a"
	token := strings.Repeat("a", 43)
	for _, old := range []string{"https://old.example/i/firsta-talitha#" + token, "https://old.example/#" + token} {
		g := a.guestLink(map[string]any{"link": old}, id)
		if g["link"] != "https://invitation.example/"+id+"#"+token {
			t.Fatal("legacy link was not normalized")
		}
	}
	for _, old := range []any{nil, "https://old.example/i/firsta-talitha", "https://old.example/#bad-token", "%invalid"} {
		if a.guestLink(map[string]any{"link": old}, id)["link"] != nil {
			t.Fatal("unrecoverable link must stay empty")
		}
	}
}

func TestGuestCodes(t *testing.T) {
	a, _ := New(nil, Config{Origin: "https://invitation.example"})
	seen := map[string]bool{}
	for i := 0; i < 100; i++ {
		code := guestCode()
		if !match(`^[A-Za-z0-9_-]{27}$`, code) || seen[code] {
			t.Fatal("invalid or duplicate guest code")
		}
		seen[code] = true
		if storedGuestCode("https://old.example/u/"+code) != code || a.guestLink(map[string]any{"link": "https://old.example/u/" + code}, "unused")["link"] != a.Config.Origin+"/u/"+code {
			t.Fatal("stored code did not survive origin normalization")
		}
	}
	code := strings.Repeat("a", 27)
	for _, raw := range []string{"/u/" + code, "https://example/u/short", "https://example/u/" + code + "#fragment", "https://example/u/" + code + "?query", "https://user@example/u/" + code, "ftp://example/u/" + code} {
		if storedGuestCode(raw) != "" {
			t.Fatalf("invalid stored link accepted: %s", raw)
		}
	}
	if len(secret()) != 43 {
		t.Fatal("session/challenge secrets must retain 256 bits")
	}
}

func TestResponseTokenBindsDisplayedSession(t *testing.T) {
	a := map[string]any{"guest_id": "a", "token_hash": hash("session-a")}
	b := map[string]any{"guest_id": "b", "token_hash": hash("session-b")}
	r := httptest.NewRequest("PUT", "/api/response", nil)
	rejects(t, func() { requireResponseToken(r, a) }, 409)
	r.Header.Set("X-Invitation-Token", responseToken(a))
	requireResponseToken(r, a)
	rejects(t, func() { requireResponseToken(r, b) }, 409)
	if responseToken(a) == a["token_hash"] || responseToken(map[string]any{}) != "" {
		t.Fatal("credential exposure or preview binding")
	}
}

func TestRequestFailureLogIsStructuredAndSanitized(t *testing.T) {
	var output bytes.Buffer
	previousWriter, previousFlags := log.Writer(), log.Flags()
	log.SetOutput(&output)
	log.SetFlags(0)
	defer log.SetOutput(previousWriter)
	defer log.SetFlags(previousFlags)
	r := httptest.NewRequest("PUT", "/api/admin/guests/secret-id?token=secret-query", nil)
	r.Header.Set("X-Request-ID", "request-123")
	logRequestFailure(r, &pgconn.PgError{Code: "23505", Message: "private database detail secret-value"})
	line := strings.TrimSpace(output.String())
	var record map[string]any
	if err := json.Unmarshal([]byte(line), &record); err != nil {
		t.Fatalf("invalid structured log: %v", err)
	}
	if record["request_id"] != "request-123" || record["operation"] != "admin" || record["method"] != "PUT" || record["sqlstate"] != "23505" {
		t.Fatalf("missing request context: %#v", record)
	}
	if strings.Contains(line, "secret-id") || strings.Contains(line, "secret-query") || strings.Contains(line, "secret-value") {
		t.Fatalf("sensitive request or database content leaked: %s", line)
	}
	if len(record["stack"].([]any)) == 0 {
		t.Fatal("stack frames missing")
	}
	output.Reset()
	logRequestFailure(r, errors.New("sensitive failure"))
	if strings.Contains(output.String(), "sensitive failure") {
		t.Fatal("panic message leaked")
	}
}

func TestWhatsappTemplateSixTokensAndLimits(t *testing.T) {
	validateSettings(map[string]any{"whatsappTemplate": "{nama} {link} {tanggal} {tempat} {jam_acara_1} {jam_acara_2}"})
	validateSettings(map[string]any{"whatsappTemplate": strings.Repeat("x", 3994) + "{link}"})
	for _, value := range []any{nil, 123, "", "   ", "{nama} {jam_acara_1}", "{link} {unknown}", "{link} {jam_acara_3}", "{link} {nama_mempelai_1}", "{link} {tanggal_acara_1}", "{link} {tempat_acara_1}", strings.Repeat("x", 3995) + "{link}"} {
		rejects(t, func() { validateSettings(map[string]any{"whatsappTemplate": value}) }, 400)
	}
}

func TestEventTemplateNamesFollowSettingsAndEscapeHTML(t *testing.T) {
	template := "<h1>{{PARTNER_ONE}} & {{PARTNER_TWO}}</h1> {{EVENT_DATE}}"
	got := renderEventTemplate(template, "2027-01-09", map[string]any{"partnerOneName": "<Nara> Kirana", "partnerTwoName": "Dimas Aditya"})
	if got != "<h1>&lt;Nara&gt; & Dimas</h1> Sabtu, 9 Januari 2027" {
		t.Fatalf("unexpected event template: %s", got)
	}
	got = renderEventTemplate(template, "2027-01-09", map[string]any{})
	if got != "<h1>Mempelai Pertama & Mempelai Kedua</h1> Sabtu, 9 Januari 2027" {
		t.Fatalf("unexpected empty event template: %s", got)
	}
}
func TestNeutralAccessPage(t *testing.T) {
	template, err := os.ReadFile("../../../frontend/access.html")
	if err != nil {
		t.Fatal(err)
	}
	page := neutralAccessPage(string(template))
	for _, leak := range []string{"{{", "}}", "og:", "Firsta", "Talitha"} {
		if strings.Contains(page, leak) {
			t.Errorf("neutral page must not contain %q", leak)
		}
	}
	for _, want := range []string{"<h1>Undangan Pernikahan</h1>", "<title>Undangan Pernikahan</title>", `id="access-message"`, `content="noindex, nofollow"`} {
		if !strings.Contains(page, want) {
			t.Errorf("neutral page is missing %q", want)
		}
	}
}

func TestThemeAndVerse(t *testing.T) {
	for _, theme := range []string{"joglo", "malam", "marun", "putih", "jawa", "sunda", "minang", "batak", "bali", "bugis"} {
		validateSettings(map[string]any{"theme": theme})
	}
	for _, theme := range []any{"", "forest", 1, nil, true} {
		rejects(t, func() { validateSettings(map[string]any{"theme": theme}) }, 400)
	}
	for _, mode := range []string{"quran", "hidden"} {
		validateSettings(map[string]any{"verseMode": mode})
	}
	rejects(t, func() { validateSettings(map[string]any{"verseMode": "bible"}) }, 400)
	rejects(t, func() { validateSettings(map[string]any{"verseMode": "custom", "verseText": "  "}) }, 400)
	v := map[string]any{"verseMode": "custom", "verseText": " Kasih itu sabar,\nkasih itu murah hati. ", "verseSource": " 1 Korintus 13:4 "}
	validateSettings(v)
	if v["verseText"] != "Kasih itu sabar,\nkasih itu murah hati." || v["verseSource"] != "1 Korintus 13:4" {
		t.Fatalf("verse text not trimmed: %#v", v)
	}
	rejects(t, func() { validateSettings(map[string]any{"verseText": strings.Repeat("a", 601)}) }, 400)
	rejects(t, func() { validateSettings(map[string]any{"verseSource": "a\tb"}) }, 400)
	rejects(t, func() { validateSettings(map[string]any{"verseMeaning": 5}) }, 400)
}
