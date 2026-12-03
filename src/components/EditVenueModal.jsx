import { useRef, useState } from "react";
import { motion } from "framer-motion";
import { X, AlertCircle, Camera, Check, Building2, Info, User, Save } from "lucide-react";
import { CITIES, ROLES, VENUE_TYPES, VENUE_PERKS } from "../data/constants";
import { resizeImage } from "../utils/image";

const FIELD = {
  width: "100%", borderRadius: 12, padding: "12px 14px",
  color: "#fff", fontSize: 14, outline: "none",
  background: "rgba(0,0,0,0.45)", border: "1px solid rgba(255,255,255,.1)",
  fontFamily: "var(--font-b)", appearance: "none",
};

function Label({ children, hint }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 8, marginBottom: 7 }}>
      <span style={{ fontFamily: "var(--font-b)", fontSize: 11, fontWeight: 700, color: "rgba(255,255,255,.45)", textTransform: "uppercase", letterSpacing: 1 }}>{children}</span>
      {hint && <span style={{ fontFamily: "var(--font-b)", fontSize: 11, color: "rgba(255,255,255,.3)" }}>{hint}</span>}
    </div>
  );
}

function Section({ icon: Icon, title, desc, children }) {
  return (
    <section style={{ padding: "22px 0", borderTop: "1px solid rgba(255,255,255,.07)" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: desc ? 4 : 16 }}>
        <div style={{ width: 28, height: 28, borderRadius: 8, background: "rgba(232,101,74,.15)", display: "flex", alignItems: "center", justifyContent: "center" }}>
          <Icon size={14} color="var(--coral)" />
        </div>
        <h3 style={{ fontFamily: "var(--font-d)", fontSize: 17, fontWeight: 700, color: "#fff" }}>{title}</h3>
      </div>
      {desc && <p style={{ fontFamily: "var(--font-b)", fontSize: 12, color: "rgba(255,255,255,.4)", margin: "0 0 16px 38px" }}>{desc}</p>}
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>{children}</div>
    </section>
  );
}

function Select({ value, onChange, options, placeholder, disabled }) {
  return (
    <div style={{ position: "relative" }}>
      <select value={value} onChange={e => onChange(e.target.value)} disabled={disabled}
        style={{ ...FIELD, paddingRight: 34, cursor: disabled ? "not-allowed" : "pointer", opacity: disabled ? .5 : 1, color: value ? "#fff" : "rgba(255,255,255,.4)" }}>
        <option value="" style={{ background: "#222" }}>{placeholder}</option>
        {options.map(o => <option key={o} value={o} style={{ background: "#222" }}>{o}</option>)}
      </select>
      <span style={{ position: "absolute", right: 12, top: "50%", transform: "translateY(-50%)", pointerEvents: "none", color: "rgba(255,255,255,.35)", fontSize: 12 }}>▾</span>
    </div>
  );
}

/**
 * Manager's venue profile editor. `cityLocked` is true while a job swap is in
 * progress — the server refuses city changes then, so we explain it up front.
 */
export default function EditVenueModal({ user, cityLocked, onClose, onSave }) {
  const fileRef = useRef(null);
  const [form, setForm] = useState({
    profilePhoto: user?.profilePhoto || "",
    venueName:    user?.venueName || "",
    venueType:    user?.venueType || "",
    city:         user?.city || "",
    address:      user?.address || "",
    website:      user?.website || "",
    instagram:    user?.instagram || "",
    bio:          user?.bio || "",
    perks:        user?.perks || [],
    roleNeeded:   user?.roleNeeded || "",
    name:         user?.name || "",
    phone:        user?.phone || "",
  });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const set = (k, v) => setForm(p => ({ ...p, [k]: v }));

  const onPhoto = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setUploading(true);
    try { set("profilePhoto", await resizeImage(file)); }
    catch { setError("Couldn't read that image. Try a JPG or PNG."); }
    setUploading(false);
    e.target.value = "";
  };

  const togglePerk = (p) => set("perks", form.perks.includes(p) ? form.perks.filter(x => x !== p) : [...form.perks, p]);

  const submit = async (e) => {
    e.preventDefault();
    if (!form.venueName.trim()) return setError("Your venue needs a name.");
    if (!form.city) return setError("Pick the city your venue is in.");
    if (!form.name.trim()) return setError("Add your name so workers know who they're talking to.");
    setError("");
    setSaving(true);
    const data = {
      ...form,
      venueName: form.venueName.trim(),
      name: form.name.trim(),
      instagram: form.instagram.trim().replace(/^@/, "").replace(/^https?:\/\/(www\.)?instagram\.com\//, "").replace(/\/$/, ""),
      website: form.website.trim(),
    };
    if (cityLocked) delete data.city;
    const result = await onSave(data);
    setSaving(false);
    if (!result.success) setError(result.error);
  };

  return (
    <motion.div
      style={{ position: "fixed", inset: 0, zIndex: 200, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.2 }}
      onClick={onClose}>
      <div style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,.82)", backdropFilter: "blur(12px)" }} />
      <motion.form onSubmit={submit}
        style={{ position: "relative", width: "100%", maxWidth: 620, background: "rgba(22,22,20,.98)", border: "1px solid rgba(255,255,255,.12)", borderRadius: 22, maxHeight: "92vh", display: "flex", flexDirection: "column", overflow: "hidden" }}
        initial={{ opacity: 0, scale: 0.96, y: 14 }} animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
        onClick={e => e.stopPropagation()}>
        <div style={{ height: 3, background: "linear-gradient(90deg, var(--coral), var(--gold))", flexShrink: 0 }} />

        {/* Header */}
        <div style={{ padding: "24px 28px 18px", display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexShrink: 0 }}>
          <div>
            <h2 style={{ fontFamily: "var(--font-d)", fontSize: 24, fontWeight: 800, color: "#fff", letterSpacing: "-0.8px", marginBottom: 4 }}>Edit venue profile</h2>
            <p style={{ fontFamily: "var(--font-b)", fontSize: 13, color: "rgba(255,255,255,.4)" }}>Workers see this when they add your venue or review a swap.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close"
            style={{ background: "none", border: "none", cursor: "pointer", color: "rgba(255,255,255,.4)", display: "flex", padding: 4 }}>
            <X size={20} />
          </button>
        </div>

        {/* Body */}
        <div style={{ padding: "0 28px", overflowY: "auto", flex: 1 }}>
          <Section icon={Building2} title="Venue">
            <div style={{ display: "flex", gap: 16, alignItems: "center" }}>
              <button type="button" onClick={() => fileRef.current?.click()}
                style={{ position: "relative", width: 76, height: 76, borderRadius: 20, overflow: "hidden", flexShrink: 0, cursor: "pointer", border: "1px dashed rgba(255,255,255,.2)", background: "rgba(255,255,255,.04)", display: "flex", alignItems: "center", justifyContent: "center", padding: 0 }}>
                {form.profilePhoto
                  ? <img src={form.profilePhoto} alt="Venue logo" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                  : <Camera size={22} color="rgba(255,255,255,.4)" />}
                {uploading && <div style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,.6)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <div style={{ width: 20, height: 20, border: "2.5px solid rgba(255,255,255,.2)", borderTopColor: "var(--coral)", borderRadius: "50%", animation: "spin .7s linear infinite" }} />
                </div>}
              </button>
              <div>
                <div style={{ fontFamily: "var(--font-b)", fontSize: 14, fontWeight: 600, color: "#fff", marginBottom: 4 }}>Logo or venue photo</div>
                <div style={{ display: "flex", gap: 8 }}>
                  <button type="button" onClick={() => fileRef.current?.click()}
                    style={{ padding: "6px 12px", borderRadius: 100, border: "1px solid rgba(255,255,255,.15)", background: "transparent", color: "rgba(255,255,255,.7)", fontFamily: "var(--font-b)", fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
                    {form.profilePhoto ? "Change" : "Upload"}
                  </button>
                  {form.profilePhoto && (
                    <button type="button" onClick={() => set("profilePhoto", "")}
                      style={{ padding: "6px 12px", borderRadius: 100, border: "none", background: "transparent", color: "rgba(255,255,255,.4)", fontFamily: "var(--font-b)", fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
                      Remove
                    </button>
                  )}
                </div>
              </div>
              <input ref={fileRef} type="file" accept="image/*" style={{ display: "none" }} onChange={onPhoto} />
            </div>

            <div>
              <Label>Venue name</Label>
              <input value={form.venueName} onChange={e => set("venueName", e.target.value)} placeholder="e.g. Reef Café" maxLength={80} style={FIELD} />
            </div>
            <div className="evm-grid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <div>
                <Label>Type</Label>
                <Select value={form.venueType} onChange={v => set("venueType", v)} options={VENUE_TYPES} placeholder="Select type…" />
              </div>
              <div>
                <Label>City</Label>
                <Select value={form.city} onChange={v => set("city", v)} options={CITIES} placeholder="Select city…" disabled={cityLocked} />
              </div>
            </div>
            {cityLocked && (
              <div style={{ display: "flex", gap: 8, fontFamily: "var(--font-b)", fontSize: 12, color: "var(--gold)", lineHeight: 1.5 }}>
                <Info size={14} style={{ flexShrink: 0, marginTop: 2 }} /> You can change the city once your current job swaps are finished.
              </div>
            )}
            <div>
              <Label hint="optional">Address</Label>
              <input value={form.address} onChange={e => set("address", e.target.value)} placeholder="Street and number" maxLength={140} style={FIELD} />
            </div>
            <div className="evm-grid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <div>
                <Label hint="optional">Website</Label>
                <input value={form.website} onChange={e => set("website", e.target.value)} placeholder="yourvenue.com.au" maxLength={200} style={FIELD} />
              </div>
              <div>
                <Label hint="optional">Instagram</Label>
                <input value={form.instagram} onChange={e => set("instagram", e.target.value)} placeholder="@yourvenue" maxLength={60} style={FIELD} />
              </div>
            </div>
          </Section>

          <Section icon={Info} title="About" desc="Help workers picture what working with you is like.">
            <div>
              <Label hint={`${form.bio.length}/600`}>Description</Label>
              <textarea value={form.bio} onChange={e => set("bio", e.target.value)} rows={4} maxLength={600}
                placeholder="What's the venue like? The team, the vibe, a typical shift…"
                style={{ ...FIELD, resize: "vertical", lineHeight: 1.6 }} />
            </div>
            <div>
              <Label>What you offer staff</Label>
              <div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>
                {VENUE_PERKS.map(p => {
                  const on = form.perks.includes(p);
                  return (
                    <button key={p} type="button" onClick={() => togglePerk(p)} aria-pressed={on}
                      style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "7px 13px", borderRadius: 100, cursor: "pointer", fontFamily: "var(--font-b)", fontSize: 12, fontWeight: 600,
                        border: `1px solid ${on ? "rgba(232,101,74,.5)" : "rgba(255,255,255,.12)"}`,
                        background: on ? "rgba(232,101,74,.15)" : "transparent", color: on ? "var(--coral)" : "rgba(255,255,255,.55)" }}>
                      {on && <Check size={11} strokeWidth={3} />} {p}
                    </button>
                  );
                })}
              </div>
            </div>
            <div>
              <Label hint="optional">Role you're looking for</Label>
              <Select value={form.roleNeeded} onChange={v => set("roleNeeded", v)} options={ROLES} placeholder="Not hiring right now" />
            </div>
          </Section>

          <Section icon={User} title="Contact" desc="Your phone isn't shown on the public venue listing.">
            <div className="evm-grid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <div>
                <Label>Your name</Label>
                <input value={form.name} onChange={e => set("name", e.target.value)} maxLength={80} style={FIELD} />
              </div>
              <div>
                <Label hint="optional">Phone</Label>
                <input value={form.phone} onChange={e => set("phone", e.target.value)} type="tel" placeholder="+61 400 000 000" maxLength={30} style={FIELD} />
              </div>
            </div>
            <div>
              <Label>Email</Label>
              <div style={{ ...FIELD, color: "rgba(255,255,255,.45)", background: "rgba(255,255,255,.03)" }}>{user?.email}</div>
            </div>
          </Section>
        </div>

        {/* Footer */}
        <div style={{ padding: "16px 28px", borderTop: "1px solid rgba(255,255,255,.08)", display: "flex", alignItems: "center", gap: 12, flexShrink: 0, flexWrap: "wrap" }}>
          {error && (
            <div style={{ flex: "1 1 100%", display: "flex", alignItems: "center", gap: 8, fontFamily: "var(--font-b)", fontSize: 13, color: "#f87171" }}>
              <AlertCircle size={15} /> {error}
            </div>
          )}
          <button type="button" onClick={onClose}
            style={{ marginLeft: "auto", padding: "11px 18px", borderRadius: 100, border: "1px solid rgba(255,255,255,.12)", background: "transparent", color: "rgba(255,255,255,.6)", fontFamily: "var(--font-b)", fontSize: 14, fontWeight: 600, cursor: "pointer" }}>
            Cancel
          </button>
          <button type="submit" disabled={saving || uploading}
            style={{ display: "inline-flex", alignItems: "center", gap: 7, padding: "11px 22px", borderRadius: 100, border: "none", background: "var(--coral)", color: "#fff", fontFamily: "var(--font-b)", fontSize: 14, fontWeight: 600, cursor: "pointer", opacity: saving || uploading ? .6 : 1 }}>
            <Save size={15} /> {saving ? "Saving…" : "Save changes"}
          </button>
        </div>
        <style>{`@media(max-width:560px){.evm-grid{grid-template-columns:1fr!important;}}`}</style>
      </motion.form>
    </motion.div>
  );
}
