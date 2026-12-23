import { createRoot } from "react-dom/client";
import { createPortal } from "react-dom";
import {
  useCallback,
  useEffect,
  useRef,
  useMemo,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  defaultWhatsappTemplate,
  invitationMessage,
  whatsappUrl,
  whatsappTokens,
  whatsappEvent,
} from "../whatsapp.js";
import { guestSummary, queryGuests, mediaType, updateSelectedGuests } from "../admin-data.js";
import { cropRectangle, cropPhoto, photoFrame } from "../image-crop.js";
import { importRows, saveImportedGuests, findDuplicates } from "../guest-import.js";
import { regionalThemes, colorThemes } from "../regional/themes.js";
import { themeImages } from "../regional/patterns.js";
import { defaultEventDate, defaultVenueName, eventDateLabels, eventTimeZone, eventTimeZones } from "../event.js";
import { fadeInSections, fadeInAnimations, playFadeIn } from "../fade-in.js";
import type {
  SectionFadeIn,
  Account,
  Session,
  Guest,
  Content,
  GiftOption,
  API,
  Confirm,
} from "./types";
import "../admin.css";
import "../studio.css";

const pages = {
  tamu: "Tamu Undangan",
  pesan: "Pesan & Preview",
  media: "Foto & Lagu",
  acara: "Detail Acara",
};
type Page = keyof typeof pages;
type EventContext = ReturnType<typeof whatsappEvent>;
const currentPage = (): Page =>
  Object.hasOwn(pages, location.hash.slice(1))
    ? (location.hash.slice(1) as Page)
    : "tamu";
const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : "Perubahan belum berhasil.";
const NavIcon = ({ index }: { index: number }) =>
  [
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
    >
      <circle cx="9" cy="7" r="3" />
      <path d="M3 21v-3a6 6 0 0 1 12 0v3M16 4a3 3 0 0 1 0 6m2 4a5 5 0 0 1 3 4v3" />
    </svg>,
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
    >
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="m3 6 9 7 9-7" />
    </svg>,
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
    >
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <circle cx="8" cy="8" r="1.5" />
      <path d="m3 17 5-5 4 4 4-6 5 7" />
    </svg>,
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
    >
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 10h18M8 2v6m8-6v6m-9 7h3v3H7z" />
    </svg>,
  ][index];
const Brand = () => (
  <a className="brand" href="#tamu" aria-label="weddinvita — Tamu Undangan"><img src="/assets/weddinvita-logo.svg" alt="" width="32" height="32"/>weddinvita</a>
);
type EditorSection = { id: string; title: string; short: string };
const themeSwatches: Record<string, string> = {
  joglo: "linear-gradient(135deg,#0b211b,#183d32 60%,#e3cfb0)",
  malam: "linear-gradient(135deg,#0b1427,#1c2f57 60%,#e6cf9a)",
  marun: "linear-gradient(135deg,#22090f,#5a1f2c 60%,#eec7b0)",
  putih: "linear-gradient(135deg,#fffaf2,#efe5d4 60%,#8a5a3c)",
};
for (const theme of regionalThemes) {
  const images = themeImages(theme);
  themeSwatches[theme.id] = `url("${images.band}") center/36px, linear-gradient(135deg,${theme.palette.deep},${theme.palette.mid} 60%,${theme.palette.accent})`;
}
const invitationThemes = [
  ...regionalThemes.map((theme) => ({id: theme.id, name: theme.name, note: theme.note, group: "Tema adat · animasi 3D"})),
  ...colorThemes.map((theme) => ({...theme, group: "Ilustrasi hutan dan variasi warna"})),
];
const eventSections: EditorSection[] = [
  {id:"pasangan",title:"Pasangan & keluarga",short:"Nama mempelai dan orang tua"},
  {id:"waktu",title:"Acara & waktu",short:"Tanggal, rangkaian, countdown"},
  {id:"lokasi",title:"Lokasi acara",short:"Tempat dan Google Maps"},
  {id:"hadiah",title:"Hadiah",short:"Rekening atau alamat pengiriman"},
  {id:"tampilan",title:"Tampilan undangan",short:"Tema, ayat atau kutipan, transisi"},
  {id:"akses",title:"Akses undangan",short:"Pengaturan limit akses"},
];
const messageSections: EditorSection[] = [
  {id:"template",title:"Pesan WhatsApp",short:"Template dan token tamu"},
  {id:"link",title:"Pratinjau tautan",short:"Judul, deskripsi, dan gambar"},
];
const mediaSections: EditorSection[] = [
  {id:"couple",title:"Foto pasangan",short:"Dua foto mempelai"},
  {id:"gallery",title:"Galeri undangan",short:"Foto untuk galeri"},
  {id:"music",title:"Lagu undangan",short:"Musik latar acara"},
];
function FadeInPreview({label, config, mode, active, media}: {label:string; config:SectionFadeIn; mode:string; active:boolean; media:Record<string,string>}) {
  const sample = useRef<HTMLSpanElement>(null);
  const animation = useRef<{cancel:()=>void} | null>(null);
  const alternateRight = useRef(false);
  const disabled = mode === "disabled";
  const play = useCallback(()=>{
    animation.current?.cancel();
    if (disabled || !sample.current) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const effect = config.animation === "alternate" || !config.animation
      ? (alternateRight.current ? "right" : "left") : config.animation;
    alternateRight.current = !alternateRight.current;
    animation.current = reduced
      ? sample.current.animate([{opacity:.6},{opacity:1}],{duration:150})
      : playFadeIn(sample.current,effect,config.duration ?? 2);
  },[config.animation,config.duration,disabled]);
  useEffect(()=>{
    if (!active || disabled || !sample.current) return;
    // Play only the visible sample, once per settings change; never loop all sections.
    const observer = new IntersectionObserver(entries=>{
      if (entries.some(entry=>entry.isIntersecting)) {play();observer.disconnect();}
    },{threshold:.5});
    observer.observe(sample.current);
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const stop = ()=>animation.current?.cancel();
    motion.addEventListener("change",stop);
    return ()=>{observer.disconnect();animation.current?.cancel();motion.removeEventListener("change",stop);};
  },[active,disabled,play]);
  return <div className="section-fade-preview">
    <div className="section-fade-stage" aria-hidden="true"><span ref={sample} data-reveal-animation={config.animation}><strong>{label}</strong>{config.animation === "fan" ? <em className="transition-photo-row">{[1,2,3].map(index=><b key={index} className="transition-photo">{media[`gallery${index}`] ? <img src={media[`gallery${index}`]} alt=""/> : `Foto ${index}`}</b>)}</em> : <><small>Pratinjau transisi undangan</small><small>Nama, foto, dan informasi acara</small></>}</span></div>
    <button type="button" disabled={disabled} aria-label={`Coba efek ${label}`} onClick={play}>Coba efek</button>
    <small>{disabled ? "Efek nonaktif untuk bagian ini." : `${config.duration ?? 2} detik · Preview otomatis saat efek atau durasi diubah. Simpan untuk menerapkan.`}</small>
  </div>;
}
function SectionNavigation({sections, current, onChange, prefix, disabled = false}: {
  sections: EditorSection[]; current: string; onChange: (id:string)=>void; prefix:string; disabled?:boolean;
}) {
  return <nav className="event-section-nav" aria-label="Bagian pengaturan">
    <p className="event-nav-title">Informasi undangan</p>
    <label className="event-mobile-select">Bagian yang diatur
      <select id={`${prefix}-section-select`} value={current} onChange={e=>onChange(e.target.value)} disabled={disabled}>
        {sections.map(section=><option key={section.id} value={section.id}>{section.title}</option>)}
      </select>
    </label>
    <div className="event-section-buttons">{sections.map(section=><button key={section.id} type="button" data-section={section.id}
      disabled={disabled} aria-current={current===section.id ? "step" : undefined} aria-controls={`${prefix}-part-${section.id}`}
      onClick={()=>onChange(section.id)}><span>{section.title}</span><small>{section.short}</small></button>)}</div>
    <p className="event-nav-help">Pilih bagian yang ingin Anda atur. Isian tetap ada saat berpindah bagian.</p>
  </nav>;
}
function ActionIcon({
  kind,
}: {
  kind: "copy" | "send" | "edit" | "filter" | "search";
}) {
  const paths = {
    copy: (
      <>
        <rect x="8" y="8" width="12" height="13" rx="2" />
        <path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3" />
      </>
    ),
    send: <path d="m21 3-7 18-4-7-7-4L21 3ZM10 14 21 3" />,
    edit: <path d="m16 3 5 5M4 15 16 3l5 5L9 20l-6 1 1-6Z" />,
    filter: <path d="M3 4h18l-7 8v7l-4 2v-9L3 4Z" />,
    search: (
      <>
        <circle cx="10" cy="10" r="7" />
        <path d="m15 15 6 6" />
      </>
    ),
  };
  return (
    <svg
      className="action-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      aria-hidden="true"
    >
      {paths[kind]}
    </svg>
  );
}
function Navigation({
  page,
  close = () => {},
}: {
  page: Page;
  close?: () => void;
}) {
  return (
    <nav className="page-nav" aria-label="Halaman pengelolaan">
      {Object.entries(pages).map(([key, title], i) => (
        <a
          key={key}
          href={`#${key}`}
          aria-current={key === page ? "page" : undefined}
          onClick={close}
        >
          <span aria-hidden="true">
            <NavIcon index={i} />
          </span>
          {title}
        </a>
      ))}
    </nav>
  );
}
function Modal({
  children,
  onClose,
  className = "",
  label,
  description,
  busy = false,
}: {
  children: ReactNode;
  onClose: () => void;
  className?: string;
  label: string;
  description?: string;
  busy?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog.querySelector("input")?.focus();
    return () => dialog.close();
  }, []);
  return createPortal(
    <dialog
      id={className === "navigation-dialog" ? "navigation" : undefined}
      ref={ref}
      className={className}
      aria-labelledby={label}
      aria-describedby={description}
      onClose={onClose}
      onCancel={(e) => {
        if (busy) e.preventDefault();
      }}
    >
      {children}
    </dialog>,
    document.body,
  );
}
function Login({
  api,
  onLogin,
}: {
  api: API;
  onLogin: (s: Session) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true);
    setError("");
    try {
      const session = await api<Session>(
        "/api/admin/login",
        "POST",
        Object.fromEntries(new FormData(form)),
      );
      form.reset();
      await onLogin(session);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <main
      id="login-screen"
      className="login-screen"
      aria-labelledby="login-title"
    >
      <section className="login-story" aria-labelledby="login-story-title">
        <a href="/" className="login-wordmark">
          <img src="/assets/weddinvita-logo.svg" alt="" width="32" height="32"/>weddinvita
        </a>
        <div className="login-statement">
          <h1 id="login-story-title">
            Siapkan
            <br />
            undangan Anda
          </h1>
          <p>
            Atur detail acara, bagikan undangan, dan lihat konfirmasi tamu.
          </p>
        </div>
      </section>
      <section className="login-form-side">
        <div className="login-panel">
          <h2 id="login-title">Selamat datang</h2>
          <p>Masuk untuk menyiapkan dan memantau undangan pernikahan Anda.</p>
          <form id="login" onSubmit={submit} aria-busy={busy}>
            {error && (
              <p id="login-error" className="form-error" role="alert">
                {error}
              </p>
            )}
            <label>
              Email
              <input
                name="email"
                type="email"
                autoComplete="username"
                required
                maxLength={254}
                placeholder="nama@email.com"
                disabled={busy}
              />
            </label>
            <label>
              Kata sandi
              <input
                name="password"
                type="password"
                autoComplete="current-password"
                required
                maxLength={1024}
                placeholder="Masukkan kata sandi"
                disabled={busy}
              />
            </label>
            <button className="primary" type="submit" disabled={busy}>
              {busy ? "Memeriksa…" : "Masuk ke akun"}
              <span aria-hidden="true">→</span>
            </button>
          </form>
          <p className="login-help">Akses khusus untuk pasangan pengantin.</p>
        </div>
        <p className="login-footer">weddinvita</p>
      </section>
    </main>
  );
}
function GuestEditor({
  guest,
  api,
  onSaved,
  onClose,
}: {
  guest: Guest | null;
  api: API;
  onSaved: (result: { link?: string }) => void;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const values = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true);
    setError("");
    try {
      const result = await api<{ link?: string }>(
        guest ? `/api/admin/guests/${guest.id}` : "/api/admin/guests",
        guest ? "PATCH" : "POST",
        { ...values, ...(guest ? { unlimited: values.unlimited === "true" } : {}) },
      );
      onSaved(result);
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      className="editor-dialog"
      label="guest-editor-title"
      onClose={onClose}
      busy={busy}
    >
      <form id="guest-form" onSubmit={submit}>
        <div className="section-heading">
          <h2 id="guest-editor-title">{guest ? "Edit Tamu" : "Tambah Tamu"}</h2>
          <button
            type="button"
            aria-label="Tutup formulir tamu"
            onClick={onClose}
            disabled={busy}
          >
            ×
          </button>
        </div>
        <p>
          Setiap undangan memiliki tautan pribadi. Jumlah Limit Akses mengikuti
          pengaturan global. Browser berbeda pada perangkat yang sama dapat
          memakai slot terpisah.
        </p>
        <label>
          Nama tamu
          <input
            name="name"
            required
            maxLength={120}
            defaultValue={guest?.name || ""}
            placeholder="Bapak/Ibu atau keluarga"
            autoComplete="off"
            autoFocus
            disabled={busy}
          />
        </label>
        <label>
          Nama yang dilihat tamu <span className="muted">(opsional)</span>
          <input
            name="displayName"
            maxLength={120}
            defaultValue={guest?.displayName || ""}
            placeholder="Kosongkan untuk memakai nama tamu"
            autoComplete="off"
            aria-describedby="display-name-help"
            disabled={busy}
          />
        </label>
        <p id="display-name-help" className="help">
          Dipakai di sampul undangan, di daftar ucapan, dan untuk {"{nama}"} di
          pesan WhatsApp. Isi jika nama tamu di atas berisi catatan pribadi,
          misalnya “Pak Budi (kantor)”.
        </p>
        <label>
          Nomor WhatsApp <span className="muted">(opsional)</span>
          <input
            name="phone"
            type="tel"
            maxLength={40}
            defaultValue={guest?.phone || ""}
            placeholder="0812… atau +62812…"
            autoComplete="off"
            aria-describedby="phone-help"
            disabled={busy}
          />
        </label>
        <p id="phone-help" className="help">
          Nomor 08… otomatis diubah ke 62…. Nomor internasional dapat memakai
          +kode negara.
        </p>
        {guest && (
          <label>
            Jumlah Limit Akses
            <select
              name="unlimited"
              defaultValue={String(guest.unlimited)}
              disabled={busy}
            >
              <option value="false">Ikuti pengaturan global</option>
              <option value="true">Tanpa limit</option>
            </select>
            <span className="help">Perubahan ini tetap menyimpan riwayat akses.</span>
          </label>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="dialog-actions">
          <button type="button" onClick={onClose} disabled={busy}>
            Batal
          </button>
          <button className="primary" disabled={busy}>
            {busy ? "Menyimpan…" : guest ? "Simpan perubahan" : "Tambah Tamu"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
function GuestImport({api, refresh, onClose, existing}: {api: API; refresh: () => Promise<void>; onClose: () => void; existing: Guest[]}) {
  const [guests, setGuests] = useState<{name: string; phone: string}[]>([]);
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const duplicates = useMemo(() => findDuplicates(guests, existing) as {index: number; guest: {name: string; phone: string}; reason: string}[], [guests, existing]);
  const toSave = skipDuplicates && duplicates.length ? guests.filter((_, i) => !duplicates.some(d => d.index === i)) : guests;
  const [busy, setBusy] = useState(false), [reading, setReading] = useState(false);
  const [error, setError] = useState(""), [saved, setSaved] = useState(0);
  async function read(file?: File) {
    setGuests([]);
    setError("");
    setSaved(0);
    if (!file) return;
    setReading(true);
    try {
      if (!/\.xlsx$/i.test(file.name) || file.size > 5 * 1024 * 1024)
        throw new Error("Pilih file Excel .xlsx, maksimal 5 MB.");
      const {readSheet} = await import("read-excel-file/browser");
      setGuests(importRows(await readSheet(file, 1)));
    } catch (e) {
      setError(`File belum dapat dibaca. ${errorMessage(e)}`);
    } finally {
      setReading(false);
    }
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!toSave.length || busy || reading) return;
    setBusy(true);
    setError("");
    const result = await saveImportedGuests(toSave,
      (chunk: {name: string; phone: string}[]) => api("/api/admin/guests/batch", "POST", {guests: chunk}), (count: number) => setSaved(saved + count));
    setGuests(toSave.slice(result.saved));
    let message = result.error ? `Import berhenti: ${errorMessage(result.error)} ${toSave.length - result.saved} tamu yang belum tersimpan masih ada di bawah; tekan Import tamu lagi untuk melanjutkan.` : "";
    try { await refresh(); } catch (e) { message += ` Daftar belum diperbarui: ${errorMessage(e)} Muat ulang halaman.`; }
    setError(message);
    setBusy(false);
  }
  return <Modal className="editor-dialog" label="guest-import-title" onClose={onClose} busy={busy || reading}>
    <form onSubmit={submit}>
      <h2 id="guest-import-title">Import Excel</h2>
      <p>Gunakan sheet pertama dengan judul kolom <strong>Nama</strong> dan <strong>WhatsApp</strong>. Nama wajib diisi; WhatsApp boleh kosong. Baris kosong dilewati. Maksimal 1.000 tamu.</p>
      <p className="help">Isi WhatsApp dengan angka berawalan kode negara, misalnya 628123456789. Kolom pada template memakai format angka tanpa desimal. Baris dengan nomor WhatsApp atau nama yang sudah ada ditandai sebagai kemungkinan duplikat dan dapat dilewati.</p>
      <p><a href="/assets/template-tamu.xlsx" download="template-tamu.xlsx">Download template Excel</a></p>
      <label>File Excel (.xlsx, maksimal 5 MB)
        <input type="file" accept=".xlsx" disabled={busy || reading} onChange={e => { void read(e.target.files?.[0]); }} />
      </label>
      {reading && <p role="status">Membaca file…</p>}
      {guests.length > 0 && <div>
        <p>{guests.length} tamu siap diimport. Pratinjau {Math.min(5, guests.length)} baris pertama:</p>
        <ul>{guests.slice(0, 5).map((guest, i) => <li key={i}>{guest.name} — {guest.phone || "Tanpa WhatsApp"}</li>)}</ul>
        {duplicates.length > 0 && <div className="info-note import-duplicates">
          <p><strong>{duplicates.length} baris kemungkinan duplikat.</strong></p>
          <ul>{duplicates.slice(0, 5).map(d => <li key={d.index}>{d.guest.name}{d.guest.phone ? ` · ${d.guest.phone}` : ""}: {d.reason}</li>)}</ul>
          {duplicates.length > 5 && <p>dan {duplicates.length - 5} baris lainnya.</p>}
          <label className="checkbox"><input type="checkbox" checked={skipDuplicates} disabled={busy} onChange={e => setSkipDuplicates(e.target.checked)} /> Lewati baris duplikat ({toSave.length} tamu akan diimport)</label>
        </div>}
      </div>}
      {saved > 0 && <p role="status">{saved} tamu berhasil diimport.</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="dialog-actions">
        <button type="button" onClick={onClose} disabled={busy || reading}>Tutup</button>
        <button className="primary" disabled={busy || reading || !toSave.length}>{busy ? "Mengimport…" : "Import tamu"}</button>
      </div>
    </form>
  </Modal>;
}
function GuestRow({
  guest,
  template,
  event,
  api,
  refresh,
  confirm,
  edit,
  copy,
  showLink,
  notice,
  selected,
  onSelect,
  bulkBusy,
}: {
  guest: Guest;
  template: string;
  event: EventContext;
  api: API;
  refresh: () => Promise<void>;
  confirm: Confirm;
  edit: () => void;
  copy: (s: string) => Promise<void>;
  showLink: (s: string) => void;
  notice: (s: string, error?: boolean) => void;
  selected: boolean;
  onSelect: () => void;
  bulkBusy: boolean;
}) {
  const [busy, setBusy] = useState(false),
    [menuOpen, setMenuOpen] = useState(false),
    [wishOpen, setWishOpen] = useState(false);
  async function toggleWish() {
    const hidden = !guest.response?.hidden;
    setBusy(true);
    try {
      await api(`/api/admin/guests/${guest.id}/wish`, "PATCH", { hidden });
      await refresh();
      notice(hidden ? `Ucapan ${guest.name} disembunyikan dari tamu lain.` : `Ucapan ${guest.name} tampil kembali.`);
    } catch (e) {
      notice(errorMessage(e), true);
    } finally {
      setBusy(false);
    }
  }
  // Opening WhatsApp marks the invitation as sent; the menu can undo it.
  async function markSent(sent: boolean) {
    try {
      await api(`/api/admin/guests/${guest.id}/sent`, "PATCH", { sent });
      await refresh();
      if (!sent) notice(`${guest.name} ditandai belum dikirim.`);
    } catch (e) {
      notice(errorMessage(e), true);
    }
  }
  async function action(kind: "active" | "link" | "devices" | "delete") {
    setMenuOpen(false);
    setBusy(true);
    const descriptions = {
      active: [
        `Undangan ${guest.name} tidak dapat dibuka lagi dan ucapannya disembunyikan. Semua akses saat ini akan dihentikan. Data tetap tersimpan dan undangan dapat diaktifkan kembali.`,
        "Nonaktifkan undangan?",
        "Nonaktifkan undangan",
      ],
      link: [
        `Tautan lama ${guest.name} tidak dapat digunakan lagi. Semua akses browser akan direset. Kirim tautan pengganti kepada tamu.`,
        "Ganti tautan undangan?",
        "Ganti tautan",
      ],
      devices: [
        `Semua akses browser ${guest.name} akan direset. Tamu dapat membuka kembali undangan melalui tautan yang sama.`,
        "Reset akses browser?",
        "Reset akses browser",
      ],
      delete: [
        `Hapus ${guest.name} beserta tautan, seluruh akses, konfirmasi, dan ucapannya? Data tidak dapat dipulihkan.`,
        "Hapus tamu?",
        "Hapus tamu",
      ],
    };
    try {
      if (
        (kind !== "active" || guest.active) &&
        !(await confirm(
          descriptions[kind][0],
          descriptions[kind][1],
          descriptions[kind][2],
        ))
      )
        return;
      const result = await api<{ link?: string }>(
        `/api/admin/guests/${guest.id}${kind === "link" ? "/link" : kind === "devices" ? "/devices" : ""}`,
        kind === "active" ? "PATCH" : kind === "link" ? "POST" : "DELETE",
        kind === "active"
          ? { active: !guest.active }
          : kind === "link"
            ? {}
            : undefined,
      );
      await refresh();
      if (result.link) showLink(result.link);
      notice(
        {
          active: "Status tamu disimpan.",
          link: "Tautan pengganti dibuat.",
          devices: "Akses browser direset.",
          delete: "Tamu dihapus.",
        }[kind],
      );
    } catch (e) {
      notice(errorMessage(e), true);
    } finally {
      setBusy(false);
    }
  }
  const attendance = guest.response?.attendance;
  const label = attendance
    ? {
        attending: "Hadir",
        not_attending: "Tidak hadir",
        unsure: "Belum pasti",
      }[attendance]
    : "Belum konfirmasi";
  const disabled = busy || bulkBusy;
  return (
    <>
      <tr className={selected ? "selected" : ""} aria-busy={busy}>
        <td>
          <label className="row-select">
            <input
              type="checkbox"
              checked={selected}
              onChange={onSelect}
              disabled={disabled}
              aria-label={`Pilih ${guest.name}`}
            />
          </label>
        </td>
        <th scope="row">
          <span className="guest-name">{guest.name}</span>
        </th>
        <td className="guest-phone" data-label="WhatsApp">
          {guest.phone || <span className="muted">—</span>}
        </td>
        <td data-label="Status">
          <span className={`tag ${guest.active ? "active" : "inactive"}`}>
            {guest.active ? "Aktif" : "Nonaktif"}
          </span>
          <span className={`sent-state${guest.sentAt ? " is-sent" : ""}`} title={guest.sentAt ? `WhatsApp dibuka ${new Date(guest.sentAt).toLocaleString("id-ID")}` : undefined}>
            {guest.sentAt ? `Terkirim ${new Date(guest.sentAt).toLocaleDateString("id-ID", { day: "numeric", month: "short" })}` : "Belum dikirim"}
          </span>
        </td>
        <td data-label="Konfirmasi">
          <span className={`tag ${attendance || "pending"}`}>{label}</span>
        </td>
        <td data-label="Jumlah hadir">{guest.response?.guestCount ?? "—"}</td>
        <td data-label="Browser">
          <span
            className={`device-count${guest.deviceLimit !== null && guest.deviceCount >= guest.deviceLimit ? " full" : ""}`}
            title={`${guest.deviceCount} browser tercatat${guest.deviceLimit === null ? "; tanpa limit" : `; batas ${guest.deviceLimit} browser`}`}
          >
            {guest.deviceCount} / {guest.deviceLimit ?? "∞"}
          </span>
        </td>
        <td data-label="Ucapan">
          {guest.response?.message ? (
            <button
              className="read-wish"
              type="button"
              onClick={() => setWishOpen(true)}
              aria-label={`Baca ucapan ${guest.name}`}
            >
              {guest.response?.hidden ? "Disembunyikan" : "Baca"}
            </button>
          ) : (
            <span className="muted">—</span>
          )}
        </td>
        <td>
          <div className="row-actions">
            <button
              className="copy-link"
              type="button"
              disabled={!guest.link || disabled}
              aria-label={`Salin tautan ${guest.name}`}
              onClick={() => copy(guest.link!)}
            >
              <ActionIcon kind="copy" />
              <span>Salin tautan</span>
            </button>
            {guest.phone && guest.link && guest.active && !disabled ? (
              <a
                className="send-link secondary"
                href={whatsappUrl(template, guest, event)}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Buka WhatsApp untuk mengirim undangan ${guest.name}`}
                onClick={() => { if (!guest.sentAt) void markSent(true); }}
              >
                <ActionIcon kind="send" />
                <span>Buka WhatsApp</span>
              </a>
            ) : (
              <button
                className="send-link"
                type="button"
                disabled
                title="Untuk membuka WhatsApp, isi nomor tamu, pastikan tautannya tersedia, dan aktifkan undangannya."
              >
                <ActionIcon kind="send" />
                <span>Buka WhatsApp</span>
              </button>
            )}
            <button
              className="icon-button quiet"
              type="button"
              disabled={disabled}
              onClick={edit}
              title="Edit tamu"
              aria-label={`Edit ${guest.name}`}
            >
              <ActionIcon kind="edit" />
            </button>
            <button
              className="icon-button quiet"
              type="button"
              disabled={disabled}
              onClick={() => setMenuOpen(true)}
              aria-haspopup="dialog"
              aria-label={`Menu tindakan ${guest.name}`}
            >
              ⋯
            </button>
          </div>
        </td>
      </tr>
      {menuOpen && (
        <Modal
          label={`actions-${guest.id}`}
          onClose={() => setMenuOpen(false)}
          busy={busy}
        >
          <div className="section-heading">
            <h2 id={`actions-${guest.id}`}>Aksi undangan</h2>
            <button
              className="icon-button quiet"
              type="button"
              onClick={() => setMenuOpen(false)}
              aria-label="Tutup aksi undangan"
            >
              ×
            </button>
          </div>
          <p>{guest.name}</p>
          {!guest.link && (
            <p className="info-note">
              Tautan lama belum tersimpan. Buat tautan baru jika tautan asli
              hilang.
            </p>
          )}
          <div className="menu-actions">
            <button onClick={() => action("active")} disabled={busy}>
              {guest.active ? "Nonaktifkan undangan" : "Aktifkan undangan"}
            </button>
            <button onClick={() => action("link")} disabled={busy}>
              Buat tautan baru
            </button>
            <button onClick={() => { setMenuOpen(false); void markSent(!guest.sentAt); }} disabled={busy}>
              {guest.sentAt ? "Tandai belum dikirim" : "Tandai sudah dikirim"}
            </button>
            <button onClick={() => action("devices")} disabled={busy}>
              Reset akses browser
            </button>
            <button
              onClick={() => action("delete")}
              className="danger"
              disabled={busy}
            >
              Hapus tamu
            </button>
          </div>
        </Modal>
      )}
      {wishOpen && (
        <Modal label={`wish-${guest.id}`} onClose={() => setWishOpen(false)}>
          <div className="section-heading">
            <h2 id={`wish-${guest.id}`}>Ucapan dan doa</h2>
            <button
              className="icon-button quiet"
              type="button"
              onClick={() => setWishOpen(false)}
              aria-label="Tutup ucapan"
            >
              ×
            </button>
          </div>
          <p>
            <strong>{guest.name}</strong>
          </p>
          <p className="wish-full">{guest.response?.message}</p>
          <p className="help">
            {guest.response?.hidden
              ? "Ucapan ini tidak tampil di daftar ucapan undangan."
              : "Ucapan ini tampil di daftar ucapan untuk semua tamu."}
          </p>
          <div className="dialog-actions">
            <button type="button" onClick={() => void toggleWish()} disabled={busy}>
              {guest.response?.hidden ? "Tampilkan lagi" : "Sembunyikan dari tamu lain"}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
function GuestsPage({
  guests,
  template,
  event,
  api,
  refresh,
  confirm,
  copy,
  showLink,
  newLink,
  dismissLink,
  edit,
  add,
  notice,
}: {
  guests: Guest[];
  template: string;
  event: EventContext;
  api: API;
  refresh: () => Promise<void>;
  confirm: Confirm;
  copy: (value: string) => Promise<void>;
  showLink: (value: string) => void;
  newLink: string;
  dismissLink: () => void;
  edit: (guest: Guest) => void;
  add: () => void;
  notice: (message: string, error?: boolean) => void;
}) {
  const [search, setSearch] = useState(""),
    [status, setStatus] = useState("all"),
    [attendance, setAttendance] = useState("all"),
    [devices, setDevices] = useState("all"),
    [sort, setSort] = useState("name-asc");
  const [page, setPage] = useState(1),
    [pageSize, setPageSize] = useState(25),
    [selected, setSelected] = useState<string[]>([]),
    [filtersOpen, setFiltersOpen] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false),
    [bulkProgress, setBulkProgress] = useState(0);
  const [importOpen, setImportOpen] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);
  async function exportGuests(links: boolean) {
    if (links && !(await confirm(
      "File ini berisi tautan pribadi semua tamu. Siapa pun yang memegang file dapat membuka undangan dan memakai slot browser tamu. Bagikan hanya kepada orang yang membantu mengirim undangan; untuk keluarga atau WO, pakai Export tanpa tautan.",
      "Export dengan tautan pribadi?",
      "Export dengan tautan",
    ))) return;
    setExportBusy(true);
    try {
      const {guestExport} = await import('../guest-export.js');
      const buffer = await guestExport(guests, template, event, {links});
      const url = URL.createObjectURL(new Blob([new Uint8Array(buffer)], {type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'daftar-tamu.xlsx';
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      notice(links ? `${guests.length} tamu diexport. Status kirim dimulai dari false dan dapat diubah di Excel.` : `${guests.length} tamu diexport tanpa tautan, bersama status konfirmasi kehadiran.`);
    } catch (e) {
      notice(errorMessage(e), true);
    } finally {
      setExportBusy(false);
    }
  }
  const scroller = useRef<HTMLDivElement>(null),
    selectAll = useRef<HTMLInputElement>(null);
  const filtered = useMemo(
    () =>
      queryGuests(guests, {
        query: search,
        status,
        attendance,
        devices,
        sort,
      }) as Guest[],
    [guests, search, status, attendance, devices, sort],
  );
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize)),
    currentPage = Math.min(page, totalPages);
  const visible = filtered.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize,
  );
  const summary = guestSummary(guests);
  useEffect(() => {
    setSelected([]);
  }, [guests, search, status, attendance, devices, sort, page, pageSize]);
  useEffect(() => {
    if (selectAll.current)
      selectAll.current.indeterminate =
        selected.length > 0 && selected.length < visible.length;
  }, [selected.length, visible.length]);
  function resetPage() {
    setPage(1);
    setSelected([]);
    if (scroller.current) scroller.current.scrollTop = 0;
  }
  function changePage(value: number) {
    const next = Math.max(1, Math.min(totalPages, Math.trunc(value) || 1));
    setPage(next);
    setSelected([]);
    if (scroller.current) scroller.current.scrollTop = 0;
    return next;
  }
  function sortBy(key: string) {
    setSort(sort === `${key}-asc` ? `${key}-desc` : `${key}-asc`);
    resetPage();
  }
  function reset() {
    setSearch("");
    setStatus("all");
    setAttendance("all");
    setDevices("all");
    setSort("name-asc");
    resetPage();
  }
  async function runBulkAction(action: boolean | null | "devices") {
    if (!selected.length) return;
    const ids = [...selected];
    const resetting = action === "devices";
    const verb = resetting ? "direset akses browsernya" : action === null ? "dihapus" : "diperbarui";
    setBulkBusy(true);
    setBulkProgress(0);
    try {
      if (
        !(await confirm(
          resetting
            ? `Semua akses browser untuk ${ids.length} tamu yang dipilih akan direset. Sesi aktif dihentikan; tamu dapat membuka kembali undangan melalui tautan yang sama.`
            : action === null
            ? `Hapus ${ids.length} tamu yang dipilih beserta tautan, seluruh akses, konfirmasi, dan ucapannya? Data tidak dapat dipulihkan.`
            : action
            ? `${ids.length} undangan yang dipilih dapat kembali dibuka.`
            : `${ids.length} undangan yang dipilih tidak dapat dibuka dan semua akses saat ini dihentikan. Data tetap tersimpan.`,
          resetting ? `Reset akses ${ids.length} tamu?` : action === null ? `Hapus ${ids.length} tamu?` : `${action ? "Aktifkan" : "Nonaktifkan"} ${ids.length} undangan?`,
          resetting ? "Reset akses browser" : action === null ? "Hapus tamu" : action ? "Aktifkan undangan" : "Nonaktifkan undangan",
        ))
      )
        return;
      const {done, error} = await updateSelectedGuests(ids, action, api, setBulkProgress);
      let failed = error ? errorMessage(error) : "";
      try {
        await refresh();
      } catch (e) {
        failed = failed || errorMessage(e);
      }
      setSelected([]);
      notice(
        failed
          ? `${done} dari ${ids.length} undangan ${verb}. ${failed}`
          : resetting ? `Akses browser ${done} tamu direset.` : action === null ? `${done} tamu berhasil dihapus.` : `Status ${done} undangan disimpan.`,
        Boolean(failed),
      );
    } catch (e) {
      notice(errorMessage(e), true);
    } finally {
      setBulkBusy(false);
    }
  }
  const sortHeader = (key: string, label: string) => (
    <button type="button" disabled={bulkBusy} onClick={() => sortBy(key)}>
      {label}
      <span aria-hidden="true">
        {sort === `${key}-asc` ? "↑" : sort === `${key}-desc` ? "↓" : "↕"}
      </span>
    </button>
  );
  return (
    <section
      id="page-tamu"
      className="page guest-page"
      aria-labelledby="guests-title"
    >
      <div className="guest-workspace">
        <header className="page-heading">
          <div>
            <h1 id="guests-title" tabIndex={-1}>
              Tamu Undangan
            </h1>
            <p>Kelola tautan undangan dan konfirmasi tamu.</p>
          </div>
          <div className="guest-heading-actions">
          <button type="button" onClick={() => void exportGuests(true)} disabled={bulkBusy || exportBusy || !guests.length} title="Export seluruh tamu dengan tautan pribadi; status kirim dilacak di Excel">{exportBusy ? 'Mengexport…' : 'Export Excel'}</button>
          <button type="button" onClick={() => void exportGuests(false)} disabled={bulkBusy || exportBusy || !guests.length} title="Nama, nomor dan konfirmasi kehadiran, tanpa tautan undangan">Export tanpa tautan</button>
          <button type="button" onClick={() => setImportOpen(true)} disabled={bulkBusy}>Import Excel</button>
          <button
            id="add-guest"
            className="primary"
            type="button"
            onClick={add}
            disabled={bulkBusy}
          >
            + Tambah tamu
          </button>
          </div>
        </header>
        {importOpen && <GuestImport api={api} refresh={refresh} existing={guests} onClose={() => setImportOpen(false)} />}
        <div className="guest-toolbar">
          <label className="search-label">
            <span className="sr-only">Cari nama atau nomor WhatsApp</span>
            <ActionIcon kind="search" />
            <input
              id="search"
              type="search"
              placeholder="Cari nama atau WhatsApp…"
              value={search}
              disabled={bulkBusy}
              onChange={(e) => {
                setSearch(e.target.value);
                resetPage();
              }}
            />
          </label>
          <label>
            <span className="sr-only">Status undangan</span>
            <select
              value={status}
              disabled={bulkBusy}
              onChange={(e) => {
                setStatus(e.target.value);
                resetPage();
              }}
              aria-label="Status undangan"
            >
              <option value="all">Semua status</option>
              <option value="active">Aktif</option>
              <option value="inactive">Nonaktif</option>
              <option value="unsent">Belum dikirim</option>
              <option value="sent">Sudah dikirim</option>
            </select>
          </label>
          <label>
            <span className="sr-only">Konfirmasi kehadiran</span>
            <select
              value={attendance}
              disabled={bulkBusy}
              onChange={(e) => {
                setAttendance(e.target.value);
                resetPage();
              }}
              aria-label="Konfirmasi kehadiran"
            >
              <option value="all">Semua konfirmasi</option>
              <option value="attending">Hadir</option>
              <option value="pending">Belum konfirmasi</option>
              <option value="not_attending">Tidak hadir</option>
              <option value="unsure">Belum pasti</option>
            </select>
          </label>
          <button
            type="button"
            onClick={() => setFiltersOpen(true)}
            disabled={bulkBusy}
            aria-haspopup="dialog"
          >
            <ActionIcon kind="filter" />
            Filter{devices !== "all" && <span className="filter-count">1</span>}
          </button>
          <button
            className="quiet"
            type="button"
            onClick={reset}
            disabled={bulkBusy}
          >
            Reset
          </button>
        </div>
        <div className="metrics" aria-label="Ringkasan undangan">
          {[
            ["Total undangan", summary.total, "total"],
            ["Konfirmasi hadir", summary.attending, "attending"],
            ["Belum konfirmasi", summary.pending, "pending"],
            ["Belum dikirim", summary.unsent, "unsent"],
            ["Nonaktif", summary.inactive, "inactive"],
            ["Perkiraan orang hadir", summary.people, "people"],
          ].map(([label, value, key]) => (
            <article className={`metric ${key}`} key={key}>
              <h2>{label}</h2>
              <strong>{Number(value).toLocaleString("id-ID")}</strong>
            </article>
          ))}
        </div>
        {newLink && (
          <div id="new-link" className="new-link">
            <div className="section-heading">
              <h2>Tautan undangan siap</h2>
              <button
                type="button"
                className="icon-button quiet"
                aria-label="Tutup tautan baru"
                onClick={dismissLink}
              >
                ×
              </button>
            </div>
            <label>
              Tautan sudah tersimpan di daftar tamu
              <input readOnly value={newLink} />
            </label>
            <button type="button" onClick={() => copy(newLink)}>
              <ActionIcon kind="copy" />
              Salin tautan
            </button>
            <p>Kirim tautan pengganti jika tautan lama telah dicabut.</p>
          </div>
        )}
        <div className="selection-bar">
          <span role="status">
            {selected.length ? (
              <strong>{selected.length} tamu dipilih pada halaman ini</strong>
            ) : (
              <>
                <strong id="guest-count">
                  {filtered.length.toLocaleString("id-ID")}
                </strong>{" "}
                tamu
                {filtered.length !== guests.length &&
                  ` dari ${guests.length.toLocaleString("id-ID")}`}
              </>
            )}
          </span>
          {selected.length ? (
            <div>
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => runBulkAction(true)}
              >
                Aktifkan
              </button>
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => runBulkAction(false)}
              >
                Nonaktifkan
              </button>
              <button type="button" disabled={bulkBusy} onClick={() => runBulkAction("devices")}>
                Reset akses browser
              </button>
              <button
                className="danger"
                type="button"
                disabled={bulkBusy}
                onClick={() => runBulkAction(null)}
              >
                Hapus tamu
              </button>
              <button
                className="quiet"
                type="button"
                disabled={bulkBusy}
                onClick={() => setSelected([])}
              >
                Batal pilihan
              </button>
              {bulkBusy && (
                <span role="status">
                  Memproses {bulkProgress}/{selected.length}…
                </span>
              )}
            </div>
          ) : (
            <span className="muted">
              Ringkasan dihitung per undangan aktif, kecuali total undangan dan nonaktif.
            </span>
          )}
        </div>
        <p className="table-hint">
          Geser tabel untuk melihat kolom dan aksi lainnya.
        </p>
        <div
          className="table-wrap"
          ref={scroller}
          tabIndex={0}
          role="region"
          aria-label="Tabel tamu, dapat digulir untuk melihat seluruh kolom dan baris"
        >
          <table>
            <caption className="sr-only">
              Daftar tamu, WhatsApp, status, konfirmasi, jumlah kehadiran,
              browser, ucapan, dan aksi
            </caption>
            <colgroup>
              <col className="select-col" />
              <col className="name-col" />
              <col className="phone-col" />
              <col className="status-col" />
              <col className="attendance-col" />
              <col className="guest-count-col" />
              <col className="devices-col" />
              <col className="wish-col" />
              <col className="actions-col" />
            </colgroup>
            <thead>
              <tr>
                <th scope="col">
                  <label className="row-select">
                    <input
                      type="checkbox"
                      ref={selectAll}
                      checked={
                        Boolean(visible.length) &&
                        selected.length === visible.length
                      }
                      disabled={!visible.length || bulkBusy}
                      onChange={(e) =>
                        setSelected(
                          e.target.checked ? visible.map((g) => g.id) : [],
                        )
                      }
                      aria-label={`Pilih semua ${visible.length} tamu pada halaman ini`}
                    />
                  </label>
                </th>
                <th
                  scope="col"
                  aria-sort={
                    sort.startsWith("name-")
                      ? sort.endsWith("asc")
                        ? "ascending"
                        : "descending"
                      : undefined
                  }
                >
                  {sortHeader("name", "Nama tamu")}
                </th>
                <th scope="col">WhatsApp</th>
                <th scope="col">Status</th>
                <th
                  scope="col"
                  aria-sort={
                    sort.startsWith("attendance-")
                      ? sort.endsWith("asc")
                        ? "ascending"
                        : "descending"
                      : undefined
                  }
                >
                  {sortHeader("attendance", "Konfirmasi")}
                </th>
                <th scope="col">Jumlah kehadiran</th>
                <th scope="col">Limit</th>
                <th scope="col">Ucapan</th>
                <th scope="col">Aksi</th>
              </tr>
            </thead>
            <tbody id="guests">
              {visible.map((guest) => (
                <GuestRow
                  key={guest.id}
                  guest={guest}
                  template={template}
                  event={event}
                  api={api}
                  refresh={refresh}
                  confirm={confirm}
                  edit={() => edit(guest)}
                  copy={copy}
                  showLink={showLink}
                  notice={notice}
                  selected={selected.includes(guest.id)}
                  onSelect={() =>
                    setSelected(
                      selected.includes(guest.id)
                        ? selected.filter((id) => id !== guest.id)
                        : [...selected, guest.id],
                    )
                  }
                  bulkBusy={bulkBusy}
                />
              ))}
            </tbody>
          </table>
          {!visible.length && (
            <p className="empty">
              {guests.length
                ? "Tidak ada tamu yang cocok. Ubah pencarian atau reset filter."
                : "Belum ada tamu. Tambahkan tamu untuk membuat tautan pertama."}
            </p>
          )}
        </div>
        <footer className="table-footer">
          <p role="status">
            {filtered.length
              ? ((currentPage - 1) * pageSize + 1).toLocaleString("id-ID")
              : 0}
            –
            {Math.min(currentPage * pageSize, filtered.length).toLocaleString(
              "id-ID",
            )}{" "}
            dari <strong>{filtered.length.toLocaleString("id-ID")}</strong>{" "}
            hasil
          </p>
          <div className="pagination">
            <label>
              Baris per halaman
              <select
                value={pageSize}
                disabled={bulkBusy}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  resetPage();
                }}
              >
                {[25, 50, 100].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            <nav aria-label="Halaman tabel tamu">
              <button
                type="button"
                disabled={currentPage === 1 || bulkBusy}
                onClick={() => changePage(currentPage - 1)}
                aria-label="Halaman sebelumnya"
              >
                ‹
              </button>
              <label>
                Halaman
                <input
                  key={`${currentPage}-${totalPages}`}
                  type="number"
                  min={1}
                  max={totalPages}
                  defaultValue={currentPage}
                  disabled={bulkBusy}
                  aria-label="Nomor halaman"
                  onBlur={(e) => {
                    e.currentTarget.value = String(
                      changePage(Number(e.currentTarget.value)),
                    );
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      e.currentTarget.value = String(
                        changePage(Number(e.currentTarget.value)),
                      );
                    }
                  }}
                />
                dari {totalPages.toLocaleString("id-ID")}
              </label>
              <button
                type="button"
                disabled={currentPage === totalPages || bulkBusy}
                onClick={() => changePage(currentPage + 1)}
                aria-label="Halaman berikutnya"
              >
                ›
              </button>
            </nav>
          </div>
        </footer>
      </div>
      {filtersOpen && (
        <Modal
          label="guest-filters-title"
          onClose={() => setFiltersOpen(false)}
        >
          <div className="section-heading">
            <h2 id="guest-filters-title">Filter tamu</h2>
            <button
              className="icon-button quiet"
              type="button"
              onClick={() => setFiltersOpen(false)}
              aria-label="Tutup filter"
            >
              ×
            </button>
          </div>
          <label>
            Limit
            <select
              value={devices}
              onChange={(e) => {
                setDevices(e.target.value);
                resetPage();
              }}
            >
              <option value="all">Semua limit</option>
              <option value="full">Batas tercapai</option>
              <option value="unused">Belum digunakan</option>
            </select>
          </label>
          <p className="help">
            Jumlah Limit Akses mengikuti pengaturan global dan pengecualian per
            undangan. Browser berbeda pada perangkat yang sama dapat memakai slot
            terpisah.
          </p>
          <div className="dialog-actions">
            <button
              className="primary"
              type="button"
              onClick={() => setFiltersOpen(false)}
            >
              Selesai
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}
type MediaState = { busy:boolean; label:string };
function MediaPage({content, api, onContent, confirm, notice, active}: {
  content:Content;api:API;onContent:(c:Content)=>void;confirm:Confirm;notice:(message:string,error?:boolean)=>void;active:boolean;
}) {
  const [part,setPart]=useState("couple");
  const [slot,setSlot]=useState("gallery1");
  const [states,setStates]=useState<Record<string,MediaState>>({});
  const [dialogOpen,setDialogOpen]=useState(false);
  const savedLayout=content.settings.galleryLayout === "9" ? "9" : "8";
  const [galleryLayout,setGalleryLayout]=useState(savedLayout);
  const galleryCount=galleryLayout === "9" ? 9 : 8;
  const visibleSlot=galleryLayout === "8" && slot === "gallery9" ? "gallery1" : slot;
  const [layoutBusy,setLayoutBusy]=useState(false);
  useEffect(()=>setGalleryLayout(savedLayout),[savedLayout]);
  const dialog=useRef<HTMLDialogElement>(null);
  const trigger=useRef<HTMLButtonElement>(null);
  const galleryBusy=Object.entries(states).some(([key,state])=>key.startsWith("gallery") && state.busy);
  const reportState=useCallback((key:string,state:MediaState)=>setStates(previous=>({...previous,[key]:state})),[]);
  const closeGallery=useCallback(()=>{
    if(matchMedia("(max-width:899px)").matches) dialog.current?.close();
    setDialogOpen(false);
    if(trigger.current?.checkVisibility()) trigger.current.focus();
  },[]);
  useEffect(()=>{
    const query=matchMedia("(max-width:899px)");
    const sync=()=>{
      const element=dialog.current!;
      if(element.open) element.close();
      if(!query.matches && active && part==="gallery") element.show();
      setDialogOpen(false);
    };
    sync();query.addEventListener("change",sync);
    return()=>query.removeEventListener("change",sync);
  },[active,part]);
  function showPart(id:string) {
    setPart(id);
    requestAnimationFrame(()=>document.getElementById(`media-part-${id}`)?.querySelector<HTMLElement>("h2")?.focus());
  }
  async function saveGalleryLayout(event:FormEvent) {
    event.preventDefault();
    if(layoutBusy || galleryBusy) return;
    setLayoutBusy(true);
    try {
      onContent(await api<Content>("/api/admin/content","PUT",{galleryLayout}));
      notice("Tampilan galeri disimpan.");
    } catch(error) {
      notice(errorMessage(error),true);
    } finally {
      setLayoutBusy(false);
    }
  }
  const card=(key:string,title:string,compact=false)=><MediaCard key={key} slot={key} title={title} caption={compact ? String(content.settings[key==="groom" ? "partnerOneName" : "partnerTwoName"] || title) : undefined} src={content.media[key]} api={api} onContent={onContent} confirm={confirm} notice={notice} compact={compact} active={active && part==="music"} onStateChange={reportState}/>;
  return <>
    <header className="page-heading"><div><h1 id="media-title" tabIndex={-1}>Foto &amp; Lagu</h1><p>Foto pasangan, koleksi galeri, dan musik. Kelola satu per satu dengan jelas.</p></div></header>
    <p className="media-format-note">2 foto pasangan · {galleryCount} foto galeri · 1 lagu. Foto JPG, PNG, WebP maksimal 12 MiB. Audio MP3, M4A, AAC, WAV, OGG/Opus, FLAC, WebM maksimal 25 MiB. Pilih foto, atur crop, lalu Unggah.</p>
    <div className="settings-workspace media-workspace">
      <SectionNavigation sections={mediaSections} current={part} onChange={showPart} prefix="media" disabled={galleryBusy && dialogOpen}/>
      <div className="media-content-column">
        <section id="media-part-couple" hidden={part!=="couple"}>
          <div className="section-heading"><h2 tabIndex={-1}>Foto pasangan</h2><span className="muted">2 slot foto</span></div>
          <div id="couple-media" className="media-grid couple-grid">{card("groom","Foto mempelai pertama",true)}{card("bride","Foto mempelai kedua",true)}</div>
        </section>
        <section id="media-part-gallery" hidden={part!=="gallery"}>
          <div className="section-heading"><h2 tabIndex={-1}>Galeri undangan</h2><span className="tag">{Array.from({length:galleryCount},(_,i)=>content.media[`gallery${i+1}`]).filter(Boolean).length}/{galleryCount} terpasang</span></div>
          <form className="gallery-layout-form" onSubmit={saveGalleryLayout} aria-busy={layoutBusy}>
            <label htmlFor="gallery-layout">Tampilan galeri
              <select id="gallery-layout" value={galleryLayout} onChange={event=>setGalleryLayout(event.target.value as "8"|"9")} disabled={layoutBusy || galleryBusy} aria-describedby="gallery-layout-help">
                <option value="8">8 foto — foto besar + thumbnail 4 × 2</option>
                <option value="9">9 foto — foto besar + thumbnail geser + kolase</option>
              </select>
            </label>
            <p id="gallery-layout-help" className="help">Mode 8 menampilkan Foto 1–8. Foto 9 disembunyikan dan tetap tersimpan; pilih mode 9 untuk menampilkannya kembali.</p>
            <button className="primary" type="submit" disabled={layoutBusy || galleryBusy || galleryLayout === savedLayout}>{layoutBusy ? "Menyimpan…" : "Simpan tampilan"}</button>
          </form>
          <div className="gallery-workbench">
            <div className="gallery-tile-grid" role="group" aria-label={`${galleryCount} slot galeri`}>{Array.from({length:9},(_,i)=>{
              const key=`gallery${i+1}`;
              return <button key={key} type="button" className="gallery-tile" data-gallery-slot={key} hidden={i>=galleryCount} aria-pressed={visibleSlot===key} disabled={galleryBusy}
                aria-controls="gallery-slot-dialog" onClick={e=>{
                  setSlot(key); trigger.current=e.currentTarget;
                  if(matchMedia("(max-width:899px)").matches){dialog.current?.showModal();setDialogOpen(true);}
                  requestAnimationFrame(()=>dialog.current?.querySelector<HTMLElement>(`[data-gallery-editor="${key}"] h3`)?.focus());
                }}>
                <span className="gallery-tile-image">{content.media[key] ? <img src={content.media[key]} alt=""/> : <NavIcon index={2}/>}</span>
                <span className="gallery-tile-caption"><strong>Foto {i+1}</strong><span>{states[key]?.label || "Belum diunggah"}</span></span>
              </button>;
            })}</div>
            <dialog ref={dialog} className="gallery-slot-dialog" id="gallery-slot-dialog" aria-labelledby="gallery-dialog-title"
              onCancel={e=>{if(galleryBusy)e.preventDefault();}} onClose={()=>{setDialogOpen(false);if(trigger.current?.checkVisibility())trigger.current.focus();}}>
              <div className="dialog-heading"><h2 id="gallery-dialog-title">Kelola foto galeri</h2><button type="button" disabled={galleryBusy} onClick={closeGallery} aria-label="Tutup editor foto">Tutup</button></div>
              {Array.from({length:9},(_,i)=>{const key=`gallery${i+1}`;return <div key={key} data-gallery-editor={key} hidden={visibleSlot!==key}>{card(key,`Galeri ${i+1}`)}</div>;})}
            </dialog>
          </div>
        </section>
        <section id="media-part-music" hidden={part!=="music"}>
          <div className="section-heading"><h2 tabIndex={-1}>Lagu undangan</h2></div>
          <div id="music-media">{card("music","Lagu undangan")}</div>
        </section>
      </div>
    </div>
  </>;
}
function MediaCard({
  slot,
  title,
  caption,
  src,
  api,
  onContent,
  confirm,
  notice,
  compact = false,
  active = true,
  onStateChange,
}: {
  compact?: boolean;
  active?: boolean;
  onStateChange?: (slot:string, state:MediaState)=>void;
  slot: string;
  title: string;
  caption?: string;
  src?: string;
  api: API;
  onContent: (c: Content) => void;
  confirm: Confirm;
  notice: (s: string, error?: boolean) => void;
}) {
  const [file, setFile] = useState<File>(),
    [busy, setBusy] = useState(false),
    [feedback, setFeedback] = useState(""),
    [error, setError] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const music = slot === "music";
  const [expanded, setExpanded] = useState(false);
  const [narrow, setNarrow] = useState(()=>matchMedia("(max-width:600px)").matches);
  const frame = photoFrame(slot, narrow);
  const initialCrop = {zoom: 1, x: 50, y: 50};
  const [crop, setCrop] = useState(initialCrop);
  const [photo, setPhoto] = useState<{file:File; image:HTMLImageElement; url:string}>();
  const drag = useRef<{clientX:number; clientY:number; x:number; y:number} | undefined>(undefined);
  const image = photo?.file === file ? photo?.image : undefined;
  const rectangle = image ? cropRectangle(image.naturalWidth, image.naturalHeight, frame.ratio, crop.zoom, crop.x, crop.y) : undefined;
  useEffect(()=>{
    const query = matchMedia("(max-width:600px)");
    const sync = ()=>setNarrow(query.matches);
    query.addEventListener("change", sync);
    return ()=>query.removeEventListener("change", sync);
  }, []);
  useEffect(() => {
    if (!file || music) return;
    let cancelled = false;
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      if (cancelled) return;
      if (!image.naturalWidth || !image.naturalHeight || image.naturalWidth * image.naturalHeight > 40000000) {
        setFeedback("Resolusi foto maksimal 40 megapiksel. Pilih foto yang lebih kecil.");
        setError(true);
        return;
      }
      setPhoto({file, image, url});
    };
    image.onerror = () => {
      if (cancelled) return;
      setFeedback("Foto tidak dapat dibaca. Pilih foto JPG, PNG, atau WebP yang valid.");
      setError(true);
    };
    image.src = url;
    return () => { cancelled = true; URL.revokeObjectURL(url); };
  }, [file, music]);
  useEffect(()=>{ if(!active) audio.current?.pause(); },[active]);
  useEffect(()=>{onStateChange?.(slot,{busy, label:busy ? "Memproses…" : error ? "Periksa berkas" : file ? "Berkas dipilih" : src ? "Terpasang" : "Belum diunggah"});},[slot,busy,error,file,src,onStateChange]);
  useEffect(() => () => audio.current?.pause(), []);
  function select(file?: File) {
    setFeedback("");
    setError(false);
    setFile(undefined);
    setPhoto(undefined);
    setCrop(initialCrop);
    drag.current = undefined;
    try {
      mediaType(file, music);
      setFile(file);
    } catch (e) {
      if (file) {
        setFeedback(errorMessage(e));
        setError(true);
      }
    }
  }
  async function update(method: "PUT" | "DELETE") {
    if (
      method === "DELETE" &&
      !(await confirm(
        slot === "preview"
          ? "Gambar pratinjau akan dihapus dan tautan gambar lama tidak dapat diakses lagi."
          : music
            ? "Musik latar akan dihapus dari undangan."
            : `${title} akan dihapus. Undangan kembali menampilkan bingkai kosong untuk foto ini.`,
        "Hapus media?",
        music ? "Hapus lagu" : "Hapus foto",
      ))
    )
      return;
    setBusy(true);
    setError(false);
    setFeedback(method === "PUT" ? "Mengunggah berkas…" : "Menghapus media…");
    try {
      const upload = method === "PUT" && file
        ? !music && image && rectangle ? await cropPhoto(image, rectangle, file) : file
        : undefined;
      const type = method === "PUT" ? mediaType(upload, music) : undefined;
      const content = await api<Content>(
        `/api/admin/media/${slot}`,
        method,
        upload,
        type,
      );
      audio.current?.pause();
      onContent(content);
      setFile(undefined);
      setPhoto(undefined);
      if (input.current) input.current.value = "";
      setFeedback("");
      notice(`${title} ${method === "PUT" ? "disimpan" : "dihapus"}.`);
      input.current?.focus();
    } catch (e) {
      setFeedback(errorMessage(e));
      setError(true);
      notice(errorMessage(e), true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <article
      className={`media-card${music ? " music-card" : ""}${compact ? " couple-photo-card" : ""}`}
      data-slot={slot}
      aria-busy={busy}
    >
      <h3 tabIndex={-1}>
        {title}
        <span className="media-state">
          {src ? "Terpasang" : "Belum diunggah"}
        </span>
      </h3>
      {src ? (
        music ? (
          <audio src={src} controls preload="none" ref={audio} />
        ) : (
          <img src={src} alt={title} loading="lazy" decoding="async" />
        )
      ) : (
        <div className="placeholder" aria-hidden="true">
          <NavIcon index={music ? 1 : 2} />
          <span>{music ? "Belum ada lagu" : "Belum ada foto"}</span>
        </div>
      )}
      {compact && <button type="button" className="couple-edit-button" disabled={busy} aria-expanded={expanded} aria-controls={`media-controls-${slot}`} onClick={()=>setExpanded(!expanded)}>{expanded ? "Tutup editor" : "Kelola foto"}</button>}
      <div className="media-controls" id={`media-controls-${slot}`} hidden={compact && !expanded}>
      <label className="file-picker">
        <span>{music ? "Pilih audio" : "Pilih foto"}</span>
        <input
          type="file"
          ref={input}
          accept={
            music
              ? "audio/mpeg,audio/mp4,audio/aac,audio/wav,audio/ogg,audio/flac,audio/webm,.mp3,.m4a,.aac,.wav,.ogg,.oga,.opus,.flac,.webm"
              : "image/jpeg,image/png,image/webp"
          }
          aria-label={`Pilih berkas ${title}`}
          disabled={busy}
          onChange={(e) => select(e.target.files?.[0])}
        />
      </label>
      <p className="file-name">{file?.name || "Belum ada berkas dipilih"}</p>
      {file && !music && (image && rectangle ? (
        <fieldset className="photo-crop" disabled={busy} aria-describedby={`crop-help-${slot}`}>
          <legend>Atur crop foto</legend>
          <p className="help" id={`crop-help-${slot}`}>Pratinjau sesuai {frame.kind === "portrait" ? "bingkai foto pasangan pada tema undangan" : frame.kind === "gallery" ? "foto utama galeri pada tema undangan" : frame.kind === "qris" ? "kode QRIS pada bagian tanda kasih" : "gambar tautan pesan"}. Geser foto untuk mengatur posisi, atau fokuskan foto lalu gunakan tombol panah.</p>
          <div className="photo-crop-scene" data-frame={frame.kind}>
          <div className="photo-crop-paper">
          <div className={`photo-crop-frame invitation-${frame.kind}-frame`} role="group" aria-label={`Atur posisi ${title}`} aria-describedby={`crop-help-${slot}`} tabIndex={busy ? -1 : 0}
            onKeyDown={e=>{
              if (busy || !["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(e.key)) return;
              e.preventDefault();
              const step = e.shiftKey ? 10 : 1;
              setCrop(previous=>({...previous,
                x: Math.max(0, Math.min(100, previous.x + (e.key === "ArrowRight" ? step : e.key === "ArrowLeft" ? -step : 0))),
                y: Math.max(0, Math.min(100, previous.y + (e.key === "ArrowDown" ? step : e.key === "ArrowUp" ? -step : 0))),
              }));
            }}
            style={{aspectRatio: rectangle.width / rectangle.height, width:`min(100%, ${Math.min(320, 280 * rectangle.width / rectangle.height)}px)`}}
            onPointerDown={e=>{
              if (busy || e.button !== 0) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current = {clientX:e.clientX, clientY:e.clientY, x:crop.x, y:crop.y};
            }}
            onPointerMove={e=>{
              if (busy || !drag.current) return;
              const bounds = e.currentTarget.getBoundingClientRect();
              const start = drag.current;
              const horizontal = image.naturalWidth - rectangle.width;
              const vertical = image.naturalHeight - rectangle.height;
              setCrop(previous=>({...previous,
                x: horizontal > 0 ? Math.max(0, Math.min(100, start.x - (e.clientX-start.clientX) / bounds.width * rectangle.width / horizontal * 100)) : 50,
                y: vertical > 0 ? Math.max(0, Math.min(100, start.y - (e.clientY-start.clientY) / bounds.height * rectangle.height / vertical * 100)) : 50,
              }));
            }}
            onPointerUp={()=>{drag.current=undefined;}}
            onPointerCancel={()=>{drag.current=undefined;}}
            onLostPointerCapture={()=>{drag.current=undefined;}}>
            <img src={photo!.url} alt="" draggable={false} style={{
              width:`${image.naturalWidth / rectangle.width * 100}%`, height:`${image.naturalHeight / rectangle.height * 100}%`,
              left:`${-rectangle.x / rectangle.width * 100}%`, top:`${-rectangle.y / rectangle.height * 100}%`,
            }}/>
          </div>
          {frame.kind === "portrait" && <p className="photo-crop-caption">{caption || title}</p>}
          </div>
          </div>
          <label>Perbesar ({crop.zoom.toFixed(1)}×)<input type="range" min="1" max="3" step="0.1" value={crop.zoom} onChange={e=>setCrop({...crop,zoom:Number(e.target.value)})}/></label>
          <button type="button" onClick={()=>setCrop(initialCrop)}>Reset crop</button>
        </fieldset>
      ) : !error && <p role="status">Menyiapkan foto…</p>)}
      <div className="media-actions">
        <button
          type="button"
          className="primary"
          disabled={busy || !file || (!music && !image)}
          onClick={() => update("PUT")}
        >
          {src ? "Ganti" : "Unggah"}
        </button>
        {file && !music && <button type="button" disabled={busy} onClick={()=>{select();if(input.current){input.current.value="";input.current.focus();}}}>Batal pilihan</button>}
        {src && (
          <button
            type="button"
            className="danger"
            disabled={busy}
            onClick={() => update("DELETE")}
          >
            Hapus
          </button>
        )}
      </div>
      {feedback && (
        <p role="status" className={`media-feedback${error ? " error" : ""}`}>
          {feedback}
        </p>
      )}
      </div>
    </article>
  );
}
function SettingsForm({
  kind,
  content,
  api,
  onContent,
  notice,
  account,
  confirm,
  previewMedia,
  giftMedia,
}: {
  kind: "messages" | "event";
  content: Content;
  api: API;
  onContent: (content: Content) => void;
  notice: (message: string, error?: boolean) => void;
  account: Account;
  confirm: Confirm;
  previewMedia?: ReactNode;
  giftMedia?: ReactNode;
}) {
  const textSetting = (key: string, fallback: string) =>
    typeof content.settings[key] === "string"
      ? (content.settings[key] as string)
      : fallback;
  const [values, setValues] = useState<Record<string, string>>(() => ({
    ...(Object.fromEntries(
      Object.entries(content.settings).filter(
        ([, value]) => typeof value === "string",
      ),
    ) as Record<string, string>),
    deviceLimit: textSetting("deviceLimit", "3"),
    deviceLimitEnabled: textSetting("deviceLimitEnabled", "true"),
    fadeInMode: textSetting("fadeInMode", "once"),
    whatsappTemplate: textSetting("whatsappTemplate", defaultWhatsappTemplate),
    eventDate: textSetting("eventDate", defaultEventDate),
    venueName: textSetting("venueName", ""),
    partnerOneName: textSetting("partnerOneName", ""),
    partnerTwoName: textSetting("partnerTwoName", ""),
    partnerOneFather: textSetting("partnerOneFather", ""),
    partnerOneMother: textSetting("partnerOneMother", ""),
    partnerTwoFather: textSetting("partnerTwoFather", ""),
    partnerTwoMother: textSetting("partnerTwoMother", ""),
  }));
  const [sectionFades, setSectionFades] = useState<Record<string, SectionFadeIn>>(content.settings.fadeInSections || {});
  const [busy, setBusy] = useState(false),
    [dirty, setDirty] = useState(false);
  const [part, setPart] = useState(kind === "messages" ? "template" : "pasangan");
  const [messageView, setMessageView] = useState("edit");
  const formRef = useRef<HTMLFormElement>(null);
  const sections = kind === "messages" ? messageSections : eventSections;
  const prefix = kind === "messages" ? "message" : "event";
  function showPart(id: string) {
    setPart(id);
    requestAnimationFrame(()=>{
      const target = document.getElementById(`${prefix}-part-${id}`);
      target?.querySelector<HTMLElement>("h2")?.focus({preventScroll:true});
      target?.scrollIntoView({block:"start", behavior:"instant"});
    });
  }
  useEffect(()=>{
    if(kind!=="event") return;
    const query=matchMedia("(min-width:1200px)");
    const update=()=>{const overview=formRef.current?.querySelector<HTMLDetailsElement>(".event-overview"); if(overview) overview.open=query.matches;};
    update();query.addEventListener("change",update);return()=>query.removeEventListener("change",update);
  },[kind]);
  const templateInput = useRef<HTMLTextAreaElement>(null);
  const [giftEnabled, setGiftEnabled] = useState(
    content.settings.giftEnabled !== "false",
  );
  const [giftDisplay, setGiftDisplay] = useState(
    content.settings.giftDisplay === "open" ? "open" : "collapsed",
  );
  const [giftAccounts, setGiftAccounts] = useState<GiftOption[]>(() =>
    Array.isArray(content.settings.giftAccounts)
      ? (content.settings.giftAccounts.map((item) =>
          item.type === "address" ? item : { ...item, type: "account" },
        ) as GiftOption[])
      : []
  );
  const field = (
    name: string,
    label: string,
    maxLength: number,
    placeholder = "",
    textarea = false,
    type = "text",
  ) => (
    <label>
      <span className="field-label">
        <span>{label}</span>
        {kind === "messages" && (
          <span className="character-count">
            {(values[name] || "").length}/{maxLength}
          </span>
        )}
      </span>
      {textarea ? (
        <textarea
          ref={name === "whatsappTemplate" ? templateInput : undefined}
          name={name}
          value={values[name] || ""}
          maxLength={maxLength}
          rows={
            name === "whatsappTemplate"
              ? 11
              : name === "linkPreviewDescription"
                ? 3
                : 4
          }
          placeholder={placeholder}
          required={name === "whatsappTemplate"}
          onChange={(e) => {
            e.target.setCustomValidity(
              name === "whatsappTemplate" && !e.target.value.includes("{link}")
                ? "Sertakan {link} agar tamu menerima tautan undangannya."
                : "",
            );
            setValues({ ...values, [name]: e.target.value });
            setDirty(true);
          }}
        />
      ) : (
        <input
          name={name}
          type={type}
          value={values[name] || ""}
          maxLength={maxLength}
          placeholder={placeholder}
          onChange={(e) => {
            setValues({ ...values, [name]: e.target.value });
            setDirty(true);
          }}
        />
      )}
    </label>
  );
  function insertToken(token: string) {
    const input = templateInput.current;
    if (!input) return;
    const start = input.selectionStart,
      end = input.selectionEnd;
    const text =
      values.whatsappTemplate.slice(0, start) +
      token +
      values.whatsappTemplate.slice(end);
    if (text.length > 4000) {
      notice("Template pesan maksimal 4000 karakter.", true);
      return;
    }
    input.setCustomValidity(
      text.includes("{link}")
        ? ""
        : "Sertakan {link} agar tamu menerima tautan undangannya.",
    );
    setValues({ ...values, whatsappTemplate: text });
    setDirty(true);
    requestAnimationFrame(() => {
      input.focus();
      input.setSelectionRange(start + token.length, start + token.length);
    });
  }
  function updateGift(index: number, item: GiftOption) {
    setGiftAccounts((accounts) =>
      accounts.map((value, i) => (i === index ? item : value)),
    );
    setDirty(true);
  }
  async function changeGiftType(index: number, type: string) {
    const item = giftAccounts[index];
    const populated =
      item.type === "account"
        ? item.bank || item.number || item.owner
        : item.recipient || item.address || item.phone;
    if (
      populated &&
      !(await confirm(
        "Isian pada informasi hadiah ini akan dikosongkan untuk jenis yang baru.",
        "Ganti jenis informasi?",
        "Ganti jenis informasi",
      ))
    )
      return;
    updateGift(
      index,
      type === "address"
        ? { type: "address", recipient: "", address: "", phone: "" }
        : { type: "account", bank: "", number: "", owner: "" },
    );
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const template = templateInput.current;
    template?.setCustomValidity(template.value.includes("{link}") ? "" : "Sertakan {link} agar tamu menerima tautan undangannya.");
    const invalid = Array.from(form.elements).find((element) =>
      element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement || element instanceof HTMLSelectElement
        ? element.willValidate && !element.checkValidity() : false,
    ) as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | undefined;
    if (invalid) {
      const section = invalid.closest<HTMLElement>("[data-settings-part]");
      if (section) setPart(section.dataset.settingsPart!);
      setMessageView("edit");
      requestAnimationFrame(()=>{ invalid.focus(); invalid.reportValidity(); });
      return;
    }
    const payload: Record<string, unknown> = Object.fromEntries(
      new FormData(e.currentTarget),
    );
    if (kind === "event") {
      payload.fadeInSections = sectionFades;
      payload.giftEnabled = String(giftEnabled);
      payload.giftDisplay = giftDisplay;
      payload.giftAccounts = giftAccounts;
    }
    setBusy(true);
    try {
      onContent(await api<Content>("/api/admin/content", "PUT", payload));
      setDirty(false);
      notice(
        kind === "messages"
          ? "Pesan WhatsApp dan pratinjau tautan disimpan."
          : "Detail acara disimpan.",
      );
    } catch (e) {
      notice(errorMessage(e), true);
    } finally {
      setBusy(false);
    }
  }
  const zone = eventTimeZone(values);
  let mapPreview = "";
  try {
    const url = new URL(values.mapEmbedUrl || "");
    if (
      url.origin === "https://www.google.com" &&
      !url.username &&
      !url.password &&
      url.pathname.startsWith("/maps/embed")
    )
      mapPreview = url.href;
  } catch {}
  const eventDate =
    (kind === "messages" ? textSetting("eventDate", defaultEventDate) : values.eventDate) || defaultEventDate;
  const venueName =
    (kind === "messages" ? textSetting("venueName", defaultVenueName) : values.venueName).trim() || defaultVenueName;
  const event = whatsappEvent(kind === "messages" ? content.settings : values);
  const privatePreview = values.linkPreviewMode === "private";
  const previewTitle = privatePreview ? "Undangan untuk Anda" :
    values.linkPreviewTitle?.trim() ||
    `Undangan Pernikahan ${textSetting("partnerOneName", values.partnerOneName).trim().split(/\s+/)[0]} & ${textSetting("partnerTwoName", values.partnerTwoName).trim().split(/\s+/)[0]}`;
  const previewDescription = privatePreview ? "Buka tautan ini untuk melihat undangan pribadi Anda." :
    values.linkPreviewDescription?.trim() ||
    `${event.date} · ${event.venue}.`;
  const exampleLink = `${account.invitationOrigin}/u/AbCdEfGhIjKlMnOpQrStUvWxYz0`;
  return (
    <form
      id={kind === "messages" ? "whatsapp-settings" : "settings"}
      className={`settings-form ${kind === "messages" ? "messages-form" : "event-form"}`}
      ref={formRef}
      onFocusCapture={e=>{
        const field=e.target as HTMLElement;
        if(!field.matches("input,textarea,select")) return;
        requestAnimationFrame(()=>{
          const bar=formRef.current?.querySelector<HTMLElement>(".settings-save-bar.has-changes");
          const bounds=field.getBoundingClientRect();
          const bottom=bar && getComputedStyle(bar).position==="sticky" ? Math.min(bar.getBoundingClientRect().top-16,innerHeight-16) : innerHeight-16;
          if(bounds.bottom>bottom || bounds.top<16) field.scrollIntoView({block:"center",behavior:"instant"});
        });
      }}
      noValidate
      onSubmit={submit}
      aria-busy={busy}
    >
      {kind === "messages" ? (
        <>
          <header className="page-heading">
            <div>
              <h1 id="whatsapp-title" tabIndex={-1}>
                Pesan &amp; Preview
              </h1>
              <p>
                Atur template pesan WhatsApp dan tampilan pratinjau tautan
                undangan.
              </p>
            </div>
          </header>
          <div className="settings-workspace message-workspace" data-view={messageView}>
            <SectionNavigation sections={sections} current={part} onChange={showPart} prefix={prefix} disabled={busy}/>
            <div className="message-content-column">
              <div className="message-view-switch" role="group" aria-label="Tampilan pesan">
                <button type="button" aria-pressed={messageView==="edit"} onClick={()=>setMessageView("edit")}>Edit</button>
                <button type="button" aria-pressed={messageView==="preview"} onClick={()=>setMessageView("preview")}>Pratinjau final</button>
              </div>
              <div className="messages-layout">
            <div className="message-editor-pane">
            <fieldset disabled={busy} className="message-edit">
              <section className="panel" id="message-part-template" data-settings-part="template" hidden={part!=="template"}>
                <div className="section-heading">
                  <h2 tabIndex={-1}>Template pesan</h2>
                  <span className="tag">Wajib {"{link}"}</span>
                </div>
                <p>
                  Gunakan {"{nama}"} untuk nama tamu, {"{link}"} untuk tautan,
                  {"{tanggal}"} untuk tanggal acara utama, dan {"{tempat}"} untuk tempat utama.
                  Gunakan {"{jam_acara_1}"} untuk jam acara pertama dan {"{jam_acara_2}"} untuk jam acara kedua.
                  Tanggal, tempat, dan jam mengikuti Detail Acara. Sertakan {"{link}"} agar tamu dapat membuka undangannya.
                </p>
                <div className="token-list">
                  <span>Sisipkan informasi acara:</span>
                  {whatsappTokens.map(([key, label]) => (
                    <button
                      type="button"
                      key={key}
                      onClick={() => insertToken(`{${key}}`)}
                      aria-label={`Sisipkan ${label}`}
                      title={`{${key}}`}
                    >
                      + {label}
                    </button>
                  ))}
                </div>
                {field(
                  "whatsappTemplate",
                  "Pesan untuk semua tamu",
                  4000,
                  "",
                  true,
                )}
                <p className="help">
                  Pesan yang sama akan memakai nama dan tautan pribadi setiap
                  tamu.
                </p>
              </section>
              <section className="panel" id="message-part-link" data-settings-part="link" hidden={part!=="link"}>
                <div className="section-heading">
                  <h2 tabIndex={-1}>Pratinjau tautan</h2>
                </div>
                <p>
                  Judul dan deskripsi saat dibagikan di WhatsApp. Kosongkan
                  untuk memakai bawaan.
                </p>
                <label>
                  Jenis pratinjau
                  <select
                    name="linkPreviewMode"
                    value={values.linkPreviewMode === "private" ? "private" : "full"}
                    onChange={(e) => {
                      setValues({ ...values, linkPreviewMode: e.target.value });
                      setDirty(true);
                    }}
                  >
                    <option value="full">Lengkap: nama pasangan, tanggal, tempat dan gambar</option>
                    <option value="private">Privat: hanya “Undangan untuk Anda”</option>
                  </select>
                </label>
                <p className="help">
                  Pratinjau privat tidak menampilkan nama, tanggal, tempat, atau
                  gambar sebelum tamu lolos pemeriksaan browser, sehingga tautan
                  yang diteruskan tidak membocorkan detail acara. Judul,
                  deskripsi dan gambar di bawah hanya dipakai pada pratinjau lengkap.
                </p>
                <div className="field-stack">
                  {field(
                    "linkPreviewTitle",
                    "Judul pratinjau",
                    120,
                    "Undangan Pernikahan Nama Pasangan",
                  )}
                  {field(
                    "linkPreviewDescription",
                    "Deskripsi pratinjau",
                    300,
                    "Deskripsi undangan",
                    true,
                  )}
                </div>
              </section>
            </fieldset>
              <section className="panel thumbnail-panel" hidden={part!=="link"}>
                <div className="section-heading">
                  <h2>Gambar pratinjau WhatsApp</h2>
                </div>
                <p>
                  JPG, PNG, WebP maksimal 12 MB. Dipotong otomatis menjadi 1200
                  × 630 piksel dan dapat diakses publik untuk pratinjau WhatsApp.
                </p>
                {previewMedia}
              </section>
            </div>
            <aside
              className="panel preview-panel"
              aria-labelledby="message-preview-title"
            >
              <h2 id="message-preview-title">Pratinjau pesan WhatsApp final</h2>
              <p>Gambar, pratinjau tautan, dan seluruh pesan tampil bersama.</p>
              <div className="whatsapp-preview">
                <div className="wa-bubble">
                  <div className="link-preview">
                    <div className="link-image">
                      {content.media.preview && !privatePreview ? (
                        <img
                          src={content.media.preview}
                          alt="Gambar pratinjau tautan WhatsApp"
                        />
                      ) : (
                        <span>Gambar pratinjau belum diunggah</span>
                      )}
                    </div>
                    <div className="link-description">
                      <strong>{previewTitle}</strong>
                      <p>{previewDescription}</p>
                      <span>{new URL(account.invitationOrigin).host}</span>
                    </div>
                  </div>
                  <pre id="message-preview" className="message-preview">
                    {invitationMessage(values.whatsappTemplate, {
                      name: "Bapak/Ibu Tamu Undangan",
                      link: exampleLink,
                    }, event)}
                  </pre>
                </div>
              </div>
              <p className="info-note">
                Pilih Buka WhatsApp pada halaman Tamu Undangan. Periksa pesannya,
                lalu kirim dari WhatsApp.
              </p>
            </aside>
              </div>
            </div>
          </div>
        </>
      ) : (
        <>
          <div className="event-editor-layout">
            <SectionNavigation sections={sections} current={part} onChange={showPart} prefix={prefix} disabled={busy}/>
            <fieldset disabled={busy} className="event-fields">
              <section className="event-part" id="event-part-pasangan" data-settings-part="pasangan" hidden={part!=="pasangan"}>
                <header className="event-part-heading"><h2 tabIndex={-1}>{eventSections.find(item=>item.id==="pasangan")!.title}</h2><p>{eventSections.find(item=>item.id==="pasangan")!.short}</p></header>
<section className="panel">
              <div className="section-heading">
                <h3>Mempelai</h3>
              </div>
              <div className="two-columns">
                {field(
                  "partnerOneName",
                  "Nama mempelai pertama",
                  120,
                  "Nama lengkap mempelai pertama",
                )}
                {field(
                  "partnerTwoName",
                  "Nama mempelai kedua",
                  120,
                  "Nama lengkap mempelai kedua",
                )}
              </div>
              <p className="help">
                Gelar akademik atau kehormatan dapat ditulis langsung pada nama.
              </p>
            </section>
<section className="panel">
              <div className="section-heading">
                <h3>Keluarga &amp; Orang Tua</h3>
              </div>
              <div className="two-columns">
                <div className="family-group">
                  <h3>Keluarga mempelai pertama</h3>
                  {field("partnerOneFather", "Nama ayah", 120, "Nama ayah")}
                  {field("partnerOneMother", "Nama ibu", 120, "Nama ibu")}
                </div>
                <div className="family-group">
                  <h3>Keluarga mempelai kedua</h3>
                  {field("partnerTwoFather", "Nama ayah", 120, "Nama ayah")}
                  {field("partnerTwoMother", "Nama ibu", 120, "Nama ibu")}
                </div>
              </div>
            </section>
              </section>
              <section className="event-part" id="event-part-waktu" data-settings-part="waktu" hidden={part!=="waktu"}>
                <header className="event-part-heading"><h2 tabIndex={-1}>{eventSections.find(item=>item.id==="waktu")!.title}</h2><p>{eventSections.find(item=>item.id==="waktu")!.short}</p></header>
<section className="panel">
              <div className="section-heading">
                <h3>Rangkaian Acara</h3>
              </div>
              {field("eventDate", "Tanggal acara utama", 10, "", false, "date")}
              <label>
                Zona waktu acara
                <select
                  name="timeZone"
                  value={zone.id}
                  onChange={(e) => {
                    setValues({ ...values, timeZone: e.target.value });
                    setDirty(true);
                  }}
                >
                  {eventTimeZones.map((item) => (
                    <option key={item.id} value={item.id}>{item.name}</option>
                  ))}
                </select>
              </label>
              <div className="event-group">
                <h3>
                  <span>1</span>Acara pertama
                </h3>
                <div className="two-columns">
                  {field("ceremonyTitle", "Nama acara", 80, "Akad Nikah")}
                  {field("ceremonyDate", "Tanggal acara pertama", 10, "", false, "date")}
                  {field("ceremonyVenue", "Tempat acara pertama", 160, "Kosongkan untuk memakai tempat utama")}
                  {field(
                    "ceremonyTime",
                    "Jam acara pertama",
                    80,
                    `Contoh: 09.00 ${zone.label}`,
                  )}
                </div>
              </div>
              <div className="event-group">
                <h3>
                  <span>2</span>Acara kedua
                </h3>
                <div className="two-columns">
                  {field("receptionTitle", "Nama acara", 80, "Resepsi")}
                  {field("receptionDate", "Tanggal acara kedua", 10, "", false, "date")}
                  {field("receptionVenue", "Tempat acara kedua", 160, "Kosongkan untuk memakai tempat utama")}
                  {field(
                    "receptionTime",
                    "Jam acara kedua",
                    80,
                    `Contoh: 11.00–13.00 ${zone.label}`,
                  )}
                </div>
              </div>
              <p className="help">
                Tanggal dan tempat tiap acara boleh berbeda. Jika dikosongkan, memakai tanggal acara utama dan tempat utama. Jam kosong ditampilkan sebagai “Waktu akan diinformasikan”.
              </p>
            </section>
<section className="panel">
              <div className="section-heading">
                <h3>Hitung Mundur</h3>
              </div>
              <div className="countdown-field">
                {field("countdownDate", "Tanggal tujuan hitung mundur", 10, "", false, "date")}
                {field(
                  "countdownTime",
                  `Waktu tujuan hitung mundur (${zone.label})`,
                  5,
                  "",
                  false,
                  "time",
                )}
              </div>
              <p className="help">
                {values.countdownDate || eventDate ? `Menuju ${eventDateLabels(values.countdownDate || eventDate).full}.` : "Hitung mundur tampil setelah tanggal ditentukan."} Tanggal kosong memakai tanggal acara utama; waktu kosong memakai pukul 00.00 {zone.label}.
              </p>
            </section>
              </section>
              <section className="event-part" id="event-part-lokasi" data-settings-part="lokasi" hidden={part!=="lokasi"}>
                <header className="event-part-heading"><h2 tabIndex={-1}>{eventSections.find(item=>item.id==="lokasi")!.title}</h2><p>{eventSections.find(item=>item.id==="lokasi")!.short}</p></header>
<section className="panel">
              <div className="section-heading">
                <h3>Lokasi Acara</h3>
              </div>
              {field("venueName", "Tempat utama", 160, "Nama gedung atau lokasi acara")}
              {field(
                "mapEmbedUrl",
                "URL embed Google Maps",
                4096,
                "https://www.google.com/maps/embed?pb=…",
                true,
              )}
              <p className="help">
                Di Google Maps, pilih Bagikan, lalu Sematkan peta. Dari kode yang
                muncul, salin alamat di dalam tanda kutip setelah src=.
                Contoh: https://www.google.com/maps/embed?pb=…
              </p>
              <div className="map-preview">
                {mapPreview ? (
                  <iframe
                    src={mapPreview}
                    title={`Pratinjau peta lokasi acara — ${venueName}`}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <p>
                    Tambahkan URL embed Google Maps untuk melihat pratinjau
                    peta.
                  </p>
                )}
              </div>
            </section>
              </section>
              <section className="event-part" id="event-part-hadiah" data-settings-part="hadiah" hidden={part!=="hadiah"}>
                <header className="event-part-heading"><h2 tabIndex={-1}>{eventSections.find(item=>item.id==="hadiah")!.title}</h2><p>{eventSections.find(item=>item.id==="hadiah")!.short}</p></header>
<section className="panel gift-panel">
              <div className="section-heading">
                <div>
                  <h3>Informasi Hadiah</h3>
                  <p>
                    Tampilkan rekening atau alamat pengiriman hadiah pada
                    undangan.
                  </p>
                </div>
                <div className="gift-controls">
                  <span className="tag">
                    {giftAccounts.length}/10 informasi
                  </span>
                  <button
                    className={`gift-switch${giftEnabled ? " is-on" : ""}`}
                    type="button"
                    role="switch"
                    aria-checked={giftEnabled}
                    aria-label="Tampilkan bagian hadiah"
                    onClick={() => {
                      setGiftEnabled(!giftEnabled);
                      setDirty(true);
                    }}
                  >
                    <span>{giftEnabled ? "ON" : "OFF"}</span>
                    <i aria-hidden="true" />
                  </button>
                </div>
              </div>
              {!giftEnabled && (
                <p className="info-note">
                  Bagian hadiah disembunyikan pada undangan. Data tetap
                  tersedia; aktifkan untuk mengubah isian.
                </p>
              )}
              <fieldset disabled={!giftEnabled} className="gift-fields">
                <label>
                  Tampilan tanda kasih
                  <select
                    value={giftDisplay}
                    aria-describedby="gift-display-help"
                    onChange={(event) => {
                      setGiftDisplay(event.target.value);
                      setDirty(true);
                    }}
                  >
                    <option value="collapsed">Tersembunyi dulu</option>
                    <option value="open">Langsung terbuka</option>
                  </select>
                </label>
                <p id="gift-display-help" className="help">
                  {giftDisplay === "open"
                    ? "Rekening dan alamat langsung tampil tanpa tombol Berbagi tanda kasih."
                    : "Tamu menekan tombol Berbagi tanda kasih untuk melihat rekening dan alamat."}
                </p>
                {giftAccounts.map((item, index) => (
                  <article className="gift-card" key={index}>
                    <div className="gift-card-heading">
                      <div>
                        <span className="tag">Informasi {index + 1}</span>
                        <label>
                          Jenis informasi
                          <select
                            value={item.type}
                            onChange={(e) =>
                              changeGiftType(index, e.target.value)
                            }
                            aria-label={`Jenis informasi hadiah ${index + 1}`}
                          >
                            <option value="account">Rekening</option>
                            <option value="address">Alamat pengiriman</option>
                          </select>
                        </label>
                      </div>
                      <button
                        type="button"
                        className="quiet danger"
                        onClick={() => {
                          setGiftAccounts(
                            giftAccounts.filter((_, i) => i !== index),
                          );
                          setDirty(true);
                        }}
                        aria-label={`Hapus informasi hadiah ${index + 1}`}
                      >
                        Hapus
                      </button>
                    </div>
                    {item.type === "account" ? (
                      <div className="account-fields">
                        <label>
                          Nama bank
                          <input
                            required
                            value={item.bank}
                            maxLength={80}
                            onChange={(e) =>
                              updateGift(index, {
                                ...item,
                                bank: e.target.value,
                              })
                            }
                          />
                        </label>
                        <label>
                          Nomor rekening
                          <input
                            required
                            value={item.number}
                            maxLength={40}
                            pattern="[0-9 ]+"
                            inputMode="numeric"
                            onChange={(e) =>
                              updateGift(index, {
                                ...item,
                                number: e.target.value,
                              })
                            }
                          />
                        </label>
                        <label>
                          Nama pemilik rekening
                          <input
                            required
                            value={item.owner}
                            maxLength={120}
                            onChange={(e) =>
                              updateGift(index, {
                                ...item,
                                owner: e.target.value,
                              })
                            }
                          />
                        </label>
                      </div>
                    ) : (
                      <div className="address-fields">
                        <div className="two-columns">
                          <label>
                            Nama penerima
                            <input
                              required
                              value={item.recipient}
                              maxLength={120}
                              onChange={(e) =>
                                updateGift(index, {
                                  ...item,
                                  recipient: e.target.value,
                                })
                              }
                            />
                          </label>
                          <label>
                            Nomor kontak (opsional)
                            <input
                              type="tel"
                              value={item.phone}
                              maxLength={40}
                              onChange={(e) =>
                                updateGift(index, {
                                  ...item,
                                  phone: e.target.value,
                                })
                              }
                            />
                          </label>
                        </div>
                        <label>
                          Alamat lengkap pengiriman
                          <textarea
                            required
                            value={item.address}
                            maxLength={1000}
                            rows={3}
                            onChange={(e) =>
                              updateGift(index, {
                                ...item,
                                address: e.target.value,
                              })
                            }
                          />
                        </label>
                      </div>
                    )}
                  </article>
                ))}
                {!giftAccounts.length && (
                  <p className="empty">Belum ada informasi hadiah.</p>
                )}
                <button
                  className="add-gift"
                  type="button"
                  disabled={giftAccounts.length >= 10}
                  onClick={() => {
                    setGiftAccounts([
                      ...giftAccounts,
                      { type: "account", bank: "", number: "", owner: "" },
                    ]);
                    setDirty(true);
                  }}
                >
                  + Tambah informasi hadiah
                </button>
              </fieldset>
              {giftMedia && (
                <div className="gift-qris-editor">
                  <p className="info-note">QRIS opsional: tamu dapat memindai kode ini dari aplikasi bank atau dompet digital. Gambar tampil di bagian tanda kasih.</p>
                  {giftMedia}
                </div>
              )}
            </section>
              </section>
              <section className="event-part" id="event-part-tampilan" data-settings-part="tampilan" hidden={part!=="tampilan"}>
                <header className="event-part-heading"><h2 tabIndex={-1}>Tampilan undangan</h2><p>Pilih tema, ayat atau kutipan, serta transisi tiap bagian saat tamu menggulir undangan.</p></header>
                <section className="panel theme-panel">
                  <h3>Tema</h3>
                  {[...new Set(invitationThemes.map((theme) => theme.group))].map((group) => (
                    <fieldset key={group} className="theme-group">
                      <legend>{group}</legend>
                      <div className="theme-options">
                        {invitationThemes.filter((theme) => theme.group === group).map((theme) => (
                          <label key={theme.id} className={`theme-option${(values.theme || "joglo") === theme.id ? " is-selected" : ""}`}>
                            <input type="radio" name="theme" value={theme.id} checked={(values.theme || "joglo") === theme.id} onChange={() => { setValues({ ...values, theme: theme.id }); setDirty(true); }} />
                            <span className="theme-swatch" style={{ background: themeSwatches[theme.id] }} aria-hidden="true" />
                            <strong>{theme.name}</strong>
                            <small>{theme.note}</small>
                          </label>
                        ))}
                      </div>
                    </fieldset>
                  ))}
                  <p className="help">Tema adat memakai animasi 3D di latar undangan. Di ponsel dengan memori kecil atau mode hemat data, tamu melihat motif dan warna yang sama tanpa animasi. Simpan, lalu buka Pratinjau untuk melihat hasilnya.</p>
                </section>
                <section className="panel verse-panel">
                  <h3>Ayat atau kutipan</h3>
                  <label>
                    Isi bagian pembuka
                    <select name="verseMode" value={values.verseMode || "quran"} onChange={(e) => { setValues({ ...values, verseMode: e.target.value }); setDirty(true); }}>
                      <option value="quran">QS. Ar-Rum 30:21 (bawaan)</option>
                      <option value="custom">Tulis ayat atau kutipan sendiri</option>
                      <option value="hidden">Sembunyikan bagian ini</option>
                    </select>
                  </label>
                  {values.verseMode === "custom" ? (
                    <>
                      <label>
                        Teks asli (opsional)
                        <textarea name="verseOriginal" rows={2} maxLength={600} value={values.verseOriginal || ""} placeholder="Misalnya teks Arab, Ibrani, atau bahasa daerah" onChange={(e) => { setValues({ ...values, verseOriginal: e.target.value }); setDirty(true); }} />
                      </label>
                      <label>
                        Teks kutipan
                        <textarea name="verseText" rows={4} maxLength={600} required value={values.verseText || ""} placeholder="Tulis ayat, doa, atau kutipan yang ingin ditampilkan" onChange={(e) => { setValues({ ...values, verseText: e.target.value }); setDirty(true); }} />
                      </label>
                      <label>
                        Sumber (opsional)
                        <input name="verseSource" maxLength={120} value={values.verseSource || ""} placeholder="Misalnya nama kitab dan ayat, atau nama penulis" onChange={(e) => { setValues({ ...values, verseSource: e.target.value }); setDirty(true); }} />
                      </label>
                      <label>
                        Makna atau terjemahan (opsional)
                        <textarea name="verseMeaning" rows={3} maxLength={600} value={values.verseMeaning || ""} onChange={(e) => { setValues({ ...values, verseMeaning: e.target.value }); setDirty(true); }} />
                      </label>
                      <p className="help">Pastikan teks terjemahan yang dipakai boleh dikutip. Baris baru tetap tampil seperti yang ditulis.</p>
                    </>
                  ) : (
                    <p className="help">{values.verseMode === "hidden" ? "Undangan langsung berlanjut dari sampul ke bagian mempelai." : "Menampilkan QS. Ar-Rum 30:21 dalam bahasa Arab beserta maknanya."}</p>
                  )}
                </section>
                <section className="panel">
                  <label>
                    Efek fade-in
                    <select name="fadeInMode" value={values.fadeInMode} aria-describedby="fade-in-help" onChange={event=>{
                      setValues({...values,fadeInMode:event.target.value});
                      setDirty(true);
                    }}>
                      <option value="disabled">Nonaktif</option>
                      <option value="once">Aktif sekali</option>
                      <option value="repeat">Aktif bolak-balik</option>
                    </select>
                  </label>
                  <p className="help" id="fade-in-help">Atur kemunculan kartu saat masuk layar. Mode sekali membuat kartu tetap terlihat setelah muncul; mode bolak-balik mengulang efek setiap kartu masuk layar. Preferensi kurangi gerakan pada perangkat tetap diutamakan.</p>
                </section>
                <section className="panel">
                  <div className="section-heading"><h3>Transisi per bagian</h3></div>
                  <p className="help">Atur arah masuk dan durasi tiap bagian secara terpisah. Foto mempelai mencakup kedua foto; kartu lokasi mencakup informasi tempat dan peta. Mode bawaan mengikuti pengaturan di atas, kecuali sampul, ayat pembuka, dan penutup yang awalnya tanpa efek.</p>
                  <p className="help" id="fade-duration-help">Durasi 0,1–10 detik. Kosongkan untuk memakai durasi bawaan 2 detik.</p>
                  {fadeInSections.map(section=>{
                    const config = sectionFades[section.id] || {};
                    const update = (next: SectionFadeIn) => {setSectionFades({...sectionFades,[section.id]:{...config,...next}});setDirty(true);};
                    return <fieldset key={section.id} className="section-fade-fields">
                      <legend>{section.label}</legend>
                      <div className="two-columns">
                        <label>Mode kemunculan
                          <select aria-label={`Mode fade-in ${section.label}`} value={config.mode || ""} onChange={e=>update({mode:e.target.value || undefined})}>
                            <option value="">Bawaan{section.staticDefault ? " (tanpa fade-in)" : " (ikuti global)"}</option>
                            <option value="disabled">Nonaktif</option><option value="once">Aktif sekali</option><option value="repeat">Aktif bolak-balik</option>
                          </select>
                        </label>
                        <label>Animasi
                          <select aria-label={`Animasi fade-in ${section.label}`} value={config.animation || "alternate"} onChange={e=>update({animation:e.target.value})}>
                            {fadeInAnimations.map(animation=><option key={animation.id} value={animation.id}>{animation.label}</option>)}
                          </select>
                        </label>
                        <label>Durasi (detik)
                          <input aria-label={`Durasi fade-in ${section.label}`} type="number" min="0.1" max="10" step="0.1" placeholder="2" aria-describedby="fade-duration-help" value={config.duration ?? ""} onChange={e=>update({duration:e.target.value==="" ? undefined : Number(e.target.value)})}/>
                        </label>
                      </div>
                      {fadeInAnimations.find(item=>item.id===config.animation)?.description && <p className="help">{fadeInAnimations.find(item=>item.id===config.animation)?.description}</p>}
                      <FadeInPreview media={content.media} active={part === "tampilan"} label={section.label} config={config} mode={config.mode || (section.staticDefault ? "disabled" : values.fadeInMode)}/>
                    </fieldset>;
                  })}
                </section>
              </section>
              <section className="event-part" id="event-part-akses" data-settings-part="akses" hidden={part!=="akses"}>
                <header className="event-part-heading"><h2 tabIndex={-1}>{eventSections.find(item=>item.id==="akses")!.title}</h2><p>{eventSections.find(item=>item.id==="akses")!.short}</p></header>
<section className="panel">
              <h3>Batas akses undangan</h3>
              <p>
                Berlaku untuk semua undangan dalam akun ini, kecuali undangan
                yang diatur tanpa limit.
              </p>
              <div className="two-columns">
                <label>
                  Pembatasan browser
                  <select
                    name="deviceLimitEnabled"
                    value={values.deviceLimitEnabled}
                    onChange={(e) => {
                      setValues({ ...values, deviceLimitEnabled: e.target.value });
                      setDirty(true);
                    }}
                  >
                    <option value="true">Aktif</option>
                    <option value="false">Nonaktif — tanpa limit</option>
                  </select>
                </label>
                <label>
                  Maksimal browser per undangan
                  <input
                    name="deviceLimit"
                    type="number"
                    min="1"
                    max="2147483647"
                    step="1"
                    required
                    value={values.deviceLimit}
                    onChange={(e) => {
                      setValues({ ...values, deviceLimit: e.target.value });
                      setDirty(true);
                    }}
                  />
                </label>
              </div>
              <p className="help">
                Riwayat akses tetap tersimpan dan browser baru tetap dicatat saat
                limit nonaktif. Setelah limit diaktifkan kembali atau diturunkan,
                browser yang sudah tercatat tetap bisa masuk; browser baru
                mengikuti batas yang berlaku. Atur pengecualian melalui Edit Tamu.
              </p>
            </section>
<section className="panel">
              <h3>Bantuan untuk tamu</h3>
              {field("hostWhatsapp", "Nomor WhatsApp pengundang", 40, "Contoh: 0812 3456 7890", false, "tel")}
              <p className="help">
                Jika tamu gagal membuka undangan (misalnya karena pemblokir iklan
                atau batas browser tercapai), halaman pembuka menampilkan tombol
                untuk menghubungi nomor ini lewat WhatsApp. Nomor hanya terlihat
                oleh pemegang tautan tamu yang valid. Kosongkan untuk
                menyembunyikan tombol.
              </p>
            </section>
              </section>
              <div className="event-part-pager">
                <button type="button" disabled={busy || part===sections[0].id} onClick={()=>showPart(sections[sections.findIndex(item=>item.id===part)-1].id)}>Sebelumnya</button>
                <span>Bagian {sections.findIndex(item=>item.id===part)+1} dari {sections.length}</span>
                <button type="button" disabled={busy || part===sections.at(-1)!.id} onClick={()=>showPart(sections[sections.findIndex(item=>item.id===part)+1].id)}>Lanjut</button>
              </div>
            </fieldset>
            <details className="event-overview">
              <summary>Ringkasan isian</summary>
              <div className="event-overview-content">
                <h2>{values.partnerOneName} &amp; {values.partnerTwoName}</h2>
                <dl>
                  <div><dt>Tanggal acara</dt><dd>{event.date}</dd></div>
                  <div><dt>Rangkaian acara</dt><dd>{values.ceremonyTitle || "Acara pertama"} · {event.ceremonyDate} · {values.ceremonyTime || "Waktu akan diinformasikan"} · {event.ceremonyVenue}<br/>{values.receptionTitle || "Acara kedua"} · {event.receptionDate} · {values.receptionTime || "Waktu akan diinformasikan"} · {event.receptionVenue}</dd></div>
                  <div><dt>Tempat</dt><dd>{venueName}</dd></div>
                  <div><dt>Tujuan countdown</dt><dd>{eventDateLabels(values.countdownDate || eventDate).full}{(values.countdownDate || eventDate) && ` · ${values.countdownTime || "00:00"} ${zone.label}`}</dd></div>
                  <div><dt>Informasi hadiah</dt><dd>{giftEnabled ? (giftDisplay === "open" ? "Langsung terbuka" : "Tersembunyi dulu") : "Disembunyikan"} · {giftAccounts.length} informasi</dd></div>
                  <div><dt>Efek fade-in</dt><dd>{values.fadeInMode === "disabled" ? "Nonaktif" : values.fadeInMode === "repeat" ? "Aktif bolak-balik" : "Aktif sekali"}</dd></div>
                  <div><dt>Batas akses</dt><dd>{values.deviceLimitEnabled==="false" ? "Tanpa limit global" : `${values.deviceLimit} browser per undangan`}</dd></div>
                </dl>
                <p>Ringkasan mengikuti isian saat ini. Tekan Simpan untuk menerapkan perubahan.</p>
              </div>
            </details>
          </div>

        </>
      )}
      <div className={`settings-save-bar${dirty ? " has-changes" : ""}`}>
        <div><p>{kind==="messages" ? "Simpan template, judul, dan deskripsi bersama. Gambar diunggah terpisah." : "Menyimpan semua bagian Detail Acara."}</p>
          <span className="save-state" role="status">{busy ? "Menyimpan…" : dirty ? "Perubahan belum disimpan" : "Pengaturan tersimpan"}</span></div>
        <button className="primary" disabled={busy}>{busy ? "Menyimpan…" : kind==="messages" ? "Simpan pesan dan pratinjau" : "Simpan detail acara"}</button>
      </div>
    </form>
  );
}
function App() {
  const [session, setSession] = useState<Session>(),
    [loading, setLoading] = useState(true),
    [guests, setGuests] = useState<Guest[]>([]),
    [content, setContent] = useState<Content>(),
    [page, setPage] = useState<Page>(currentPage),
    [status, setStatus] = useState<{ message: string; error: boolean }>(),
    [navigation, setNavigation] = useState(false),
    [editor, setEditor] = useState<{ guest: Guest | null }>(),
    [newLink, setNewLink] = useState(""),
    [manualLink, setManualLink] = useState(""),
    [loggingOut, setLoggingOut] = useState(false);
  const [confirmation, setConfirmation] = useState<{
    message: string;
    title: string;
    action: string;
  }>();
  const csrf = useRef("");
  const pendingConfirmation = useRef<((yes: boolean) => void) | undefined>(
    undefined,
  );
  const notice = useCallback(
    (message: string, error = false) => setStatus({ message, error }),
    [],
  );
  useEffect(() => {
    if (!status || status.error) return;
    const timer = setTimeout(() => setStatus(undefined), 3000);
    return () => clearTimeout(timer);
  }, [status]);
  const clearSession = useCallback(() => {
    csrf.current = "";
    pendingConfirmation.current?.(false);
    pendingConfirmation.current = undefined;
    setConfirmation(undefined);
    setSession(undefined);
    setGuests([]);
    setContent(undefined);
    setNavigation(false);
    setEditor(undefined);
    setNewLink("");
    setManualLink("");
    setStatus(undefined);
    setLoading(false);
  }, []);
  const api: API = useCallback(
    async <T,>(
      path: string,
      method = "GET",
      value?: unknown,
      type?: string,
    ): Promise<T> => {
      const token = csrf.current,
        headers: Record<string, string> = {};
      const options: RequestInit = { method, headers };
      if (method !== "GET") headers["X-CSRF-Token"] = token;
      if (value instanceof File) {
        headers["Content-Type"] = type || value.type;
        options.body = value;
      } else if (value !== undefined) {
        headers["Content-Type"] = "application/json";
        options.body = JSON.stringify(value);
      }
      let response: Response;
      try {
        response = await fetch(path, options);
      } catch {
        throw new Error("Koneksi terputus. Periksa jaringan lalu coba lagi.");
      }
      let result;
      try {
        result = await response.json();
      } catch {
        throw new Error("Server belum dapat merespons. Coba lagi sebentar.");
      }
      if (token !== csrf.current)
        throw new Error("Sesi berubah. Silakan masuk kembali.");
      if (!response.ok) {
        if (response.status === 401 && path !== "/api/admin/login")
          clearSession();
        throw Object.assign(
          new Error(result.error || "Perubahan belum berhasil."),
          { status: response.status },
        );
      }
      return result as T;
    },
    [clearSession],
  );
  // shortcut: guests load in one request; move paging to the API if loading the full list becomes slow.
  const refreshGuests = async () =>
    setGuests(await api<Guest[]>("/api/admin/guests"));
  const signedIn = async (s: Session) => {
    csrf.current = s.csrf;
    const [g, c] = await Promise.all([
      api<Guest[]>("/api/admin/guests"),
      api<Content>("/api/admin/content"),
    ]);
    setSession(s);
    setGuests(g);
    setContent(c);
    setStatus(undefined);
    setLoading(false);
  };
  useEffect(() => {
    api<Session>("/api/admin/session")
      .then(signedIn)
      .catch((e) => {
        clearSession();
        if (e.status !== 401) notice(errorMessage(e), true);
      });
  }, [api]);
  useEffect(() => {
    const select = () => {
      setPage(currentPage());
      window.scrollTo(0, 0);
      requestAnimationFrame(() =>
        document
          .querySelector<HTMLElement>(`#page-${currentPage()} h1`)
          ?.focus({ preventScroll: true }),
      );
    };
    window.addEventListener("hashchange", select);
    return () => window.removeEventListener("hashchange", select);
  }, []);
  useEffect(() => {
    document.title = session
      ? `weddinvita — ${pages[page]}`
      : "weddinvita — Masuk ke akun";
  }, [session, page]);
  const confirm: Confirm = (message, title, action) =>
    new Promise((resolve) => {
      pendingConfirmation.current = resolve;
      setConfirmation({ message, title, action });
    });
  function finishConfirmation(yes: boolean) {
    pendingConfirmation.current?.(yes);
    pendingConfirmation.current = undefined;
    setConfirmation(undefined);
  }
  async function logout() {
    setNavigation(false);
    setLoggingOut(true);
    try {
      await api("/api/admin/logout", "POST", {});
      clearSession();
      notice("Anda sudah keluar.");
    } catch (e) {
      notice(errorMessage(e), true);
    } finally {
      setLoggingOut(false);
    }
  }
  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      notice("Tautan disalin.");
    } catch {
      setManualLink(value);
    }
  }
  function showLink(value: string) {
    setNewLink(value);
    requestAnimationFrame(() =>
      document.querySelector("#new-link")?.scrollIntoView({
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "instant"
          : "smooth",
        block: "center",
      }),
    );
  }
  const mediaCard = (slot: string, title: string) => (
    <MediaCard
      key={slot}
      slot={slot}
      title={title}
      src={content?.media[slot]}
      api={api}
      onContent={setContent}
      confirm={confirm}
      notice={notice}
    />
  );
  const eventContext = whatsappEvent(content?.settings || {});
  const footer = (
    <div className="sidebar-footer">
      <a
        className="preview-link"
        href="/preview"
        target="_blank"
        rel="noopener"
      >
        Lihat undangan <span aria-hidden="true">↗</span>
      </a>
      <button
        type="button"
        className="quiet danger"
        onClick={logout}
        disabled={loggingOut}
      >
        Keluar <span aria-hidden="true">↪</span>
      </button>
    </div>
  );
  return (
    <>
      {loading ? (
        <p id="loading" className="loading" role="status">
          Memuat weddinvita…
        </p>
      ) : !session ? (
        <Login api={api} onLogin={signedIn} />
      ) : (
        content && (
          <div id="dashboard" className="dashboard">
            <aside className="sidebar" aria-label="Navigasi portal undangan">
              <Brand />
              <Navigation page={page} />
              {footer}
            </aside>
            <div className="workspace">
              <header className="mobile-header">
                <Brand />
                <button
                  type="button"
                  aria-haspopup="dialog"
                  aria-controls="navigation"
                  onClick={() => setNavigation(true)}
                >
                  Menu
                </button>
              </header>
              <div className="account-context">
                <span>Undangan pernikahan</span>
                <span title={session.account.tenant.name}>
                  {session.account.tenant.name}
                </span>
              </div>
              <main id="main-content">
                <div hidden={page !== "tamu"}>
                  <GuestsPage
                    guests={guests}
                    event={eventContext}
                    template={
                      typeof content.settings.whatsappTemplate === "string"
                        ? content.settings.whatsappTemplate
                        : defaultWhatsappTemplate
                    }
                    api={api}
                    refresh={refreshGuests}
                    confirm={confirm}
                    copy={copy}
                    showLink={showLink}
                    newLink={newLink}
                    dismissLink={() => setNewLink("")}
                    edit={(guest) => setEditor({ guest })}
                    add={() => setEditor({ guest: null })}
                    notice={notice}
                  />
                </div>
                <section
                  id="page-pesan"
                  className="page"
                  aria-labelledby="whatsapp-title"
                  hidden={page !== "pesan"}
                >
                  <SettingsForm
                    kind="messages"
                    content={content}
                    api={api}
                    onContent={setContent}
                    notice={notice}
                    account={session.account}
                    confirm={confirm}
                    previewMedia={mediaCard("preview", "Gambar pratinjau WhatsApp")}
                  />
                </section>
                <section
                  id="page-media"
                  className="page"
                  aria-labelledby="media-title"
                  hidden={page !== "media"}
                >
                  <MediaPage content={content} api={api} onContent={setContent} confirm={confirm} notice={notice} active={page==="media"}/>

                </section>
                <section
                  id="page-acara"
                  className="page"
                  aria-labelledby="event-settings-title"
                  hidden={page !== "acara"}
                >
                  <header className="page-heading">
                    <div>
                      <h1 id="event-settings-title" tabIndex={-1}>
                        Detail Acara
                      </h1>
                      <p>
                        Kelola informasi mempelai, keluarga, waktu rangkaian
                        acara, lokasi, dan hadiah.
                      </p>
                    </div>
                  </header>
                  <SettingsForm
                    kind="event"
                    content={content}
                    api={api}
                    onContent={(c) => {
                      setContent(c);
                      void refreshGuests().catch(() =>
                        notice("Gagal memuat ulang daftar tamu.", true),
                      );
                    }}
                    notice={notice}
                    account={session.account}
                    confirm={confirm}
                    giftMedia={mediaCard("qris", "Gambar QRIS")}
                  />
                </section>
              </main>
              <footer className="workspace-footer">weddinvita</footer>
            </div>
          </div>
        )
      )}
      {status && (
        <div
          id="status"
          role={status.error ? "alert" : "status"}
          className={`status${status.error ? " error" : ""}`}
        >
          <span>{status.message}</span>
          <button
            type="button"
            aria-label="Tutup pemberitahuan"
            onClick={() => setStatus(undefined)}
          >
            ×
          </button>
        </div>
      )}
      {navigation && session && (
        <Modal
          label="navigation-title"
          className="navigation-dialog"
          onClose={() => setNavigation(false)}
        >
          <div className="section-heading">
            <h2 id="navigation-title">Menu Undangan</h2>
            <button
              className="icon-button quiet"
              type="button"
              aria-label="Tutup menu"
              onClick={() => setNavigation(false)}
            >
              ×
            </button>
          </div>
          <Navigation page={page} close={() => setNavigation(false)} />
          {footer}
        </Modal>
      )}
      {editor && (
        <GuestEditor
          guest={editor.guest}
          api={api}
          onClose={() => setEditor(undefined)}
          onSaved={(result) => {
            if (result.link) showLink(result.link);
            notice(editor.guest ? "Data tamu disimpan." : "Tamu ditambahkan.");
            void refreshGuests().catch(() =>
              notice("Tamu tersimpan. Muat ulang daftar untuk melihat perubahan.", true),
            );
          }}
        />
      )}
      {confirmation && (
        <Modal
          label="confirm-title"
          description="confirm-message"
          onClose={() => finishConfirmation(false)}
        >
          <form
            method="dialog"
            onSubmit={(e) => {
              e.preventDefault();
              finishConfirmation(
                (e.nativeEvent as SubmitEvent).submitter?.getAttribute(
                  "value",
                ) === "confirm",
              );
            }}
          >
            <h2 id="confirm-title">{confirmation.title}</h2>
            <p id="confirm-message">{confirmation.message}</p>
            <div className="dialog-actions">
              <button value="cancel" autoFocus>
                Batal
              </button>
              <button value="confirm" className="primary">
                {confirmation.action}
              </button>
            </div>
          </form>
        </Modal>
      )}
      {manualLink && (
        <Modal label="copy-title" onClose={() => setManualLink("")}>
          <form
            method="dialog"
            onSubmit={(e) => {
              e.preventDefault();
              setManualLink("");
            }}
          >
            <h2 id="copy-title">Salin tautan undangan</h2>
            <p>
              Tautan belum dapat disalin otomatis. Silakan salin tautan di bawah.
            </p>
            <label>
              Tautan undangan
              <input
                readOnly
                value={manualLink}
                autoFocus
                onFocus={(e) => e.target.select()}
              />
            </label>
            <div className="dialog-actions">
              <button className="primary">Selesai</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
