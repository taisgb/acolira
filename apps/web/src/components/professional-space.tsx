"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { ExternalLink, Globe2, ImageIcon, Lock, Palette, Trash2, Upload } from "lucide-react";
import { api, request } from "@/lib/api";
import type { AccentTheme, ProfessionalSpace } from "@/lib/types";
import { ProfessionalSpacePublicFrame } from "./professional-space-public";
import { PatientProfessionalIdentity } from "./patient-professional-identity";
import { accentForTheme } from "@/lib/professional-space";
import { spaceFormErrors, spaceSnapshot } from "@/lib/professional-space-form";
import { Button } from "./ui/button";
import { Card, ErrorText, Header, Message, Resource, useResource } from "./common";

const themes: { id: AccentTheme; label: string; color: string }[] = [
  { id: "SAGE", label: "Sálvia", color: "#365d4c" },
  { id: "TEAL", label: "Verde azulado", color: "#2f6661" },
  { id: "BLUE", label: "Azul sereno", color: "#49677d" },
  { id: "PLUM", label: "Ameixa", color: "#70566d" },
  { id: "TERRACOTTA", label: "Terracota", color: "#8a5d4a" },
  { id: "NEUTRAL", label: "Neutro", color: "#59635e" },
];

const slugPattern = /^[a-z](?![a-z0-9-]*--)[a-z0-9-]{1,38}[a-z0-9]$/;
const spaceDomain = process.env.NEXT_PUBLIC_SPACE_DOMAIN || "acolira.com.br";

function ToggleSwitch({
  checked,
  disabled,
  onToggle,
  label,
}: {
  checked: boolean;
  disabled?: boolean;
  onToggle: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={`preference-switch ${checked ? "is-on" : ""}`}
      disabled={disabled}
      onClick={onToggle}
    >
      <span />
    </button>
  );
}

function SettingToggleRow({
  title,
  description,
  checked,
  disabled,
  onToggle,
}: {
  title: string;
  description: string;
  checked: boolean;
  disabled?: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="setting-toggle-row">
      <span>
        <strong>{title}</strong>
        <small>{description}</small>
      </span>
      <ToggleSwitch checked={checked} disabled={disabled} onToggle={onToggle} label={title} />
    </div>
  );
}

export function ProfessionalSpaceSettings({ professionalName }: { professionalName: string }) {
  const resource = useResource<ProfessionalSpace>("/me/professional-space");
  const [spaceName, setSpaceName] = useState("");
  const [welcomeMessage, setWelcomeMessage] = useState("");
  const [publicBio, setPublicBio] = useState("");
  const [guidance, setGuidance] = useState("");
  const [registration, setRegistration] = useState("");
  const [showCrp, setShowCrp] = useState(false);
  const [showBio, setShowBio] = useState(false);
  const [active, setActive] = useState(false);
  const [siteUrl, setSiteUrl] = useState("");
  const [schedulingUrl, setSchedulingUrl] = useState("");
  const [whatsappUrl, setWhatsappUrl] = useState("");
  const [instagramUrl, setInstagramUrl] = useState("");
  const [accentTheme, setAccentTheme] = useState<AccentTheme>("SAGE");
  const [slug, setSlug] = useState("");
  const [slugStatus, setSlugStatus] = useState<"" | "available" | "unavailable">("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [logoRevision, setLogoRevision] = useState(0);

  const initialized = useRef(false);
  const actionLock = useRef(false);
  const slugRequest = useRef(0);
  const [section, setSection] = useState("identity");
  const [surface, setSurface] = useState<"public" | "patient">("public");
  const [device, setDevice] = useState<"mobile" | "desktop">("mobile");
  const [fieldErrors, setFieldErrors] = useState<Record<string,string>>({});
  const draft = {spaceName,welcomeMessage,publicBio,guidance,registration,showCrp,showBio,active,siteUrl,schedulingUrl,whatsappUrl,instagramUrl,accentTheme,slug};
  const dirty = Boolean(resource.data && initialized.current && spaceSnapshot(draft) !== spaceSnapshot(resource.data));
  useEffect(() => {
    if (!dirty && !busy) return;
    const unload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    const leave = (event: MouseEvent) => {
      const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(anchor instanceof HTMLAnchorElement) || anchor.target === "_blank" || anchor.hash && anchor.pathname === location.pathname || event.defaultPrevented || event.ctrlKey || event.metaKey) return;
      if (!window.confirm(busy ? "Uma alteração está sendo salva. Sair desta página?" : "Há alterações não salvas. Sair sem salvar?")) { event.preventDefault(); event.stopPropagation(); }
    };
    window.addEventListener("beforeunload", unload);
    document.addEventListener("click", leave, true);
    return () => { window.removeEventListener("beforeunload", unload); document.removeEventListener("click", leave, true); };
  }, [dirty,busy]);

  useEffect(() => {
    if (!resource.data || initialized.current) return;
    initialized.current = true;
    setSpaceName(resource.data.spaceName ?? "");
    setWelcomeMessage(resource.data.welcomeMessage ?? "");
    setPublicBio(resource.data.publicBio ?? "");
    setGuidance(resource.data.guidance ?? "");
    setRegistration(resource.data.registration ?? "");
    setShowCrp(resource.data.showCrp);
    setShowBio(resource.data.showBio);
    setActive(resource.data.active);
    setSiteUrl(resource.data.siteUrl ?? "");
    setSchedulingUrl(resource.data.schedulingUrl ?? "");
    setWhatsappUrl(resource.data.whatsappUrl ?? "");
    setInstagramUrl(resource.data.instagramUrl ?? "");
    setAccentTheme(resource.data.accentTheme);
    setSlug(resource.data.slug ?? "");
    setSlugStatus("");
  }, [resource.data]);

  function optionalUrl(value: string) {
    return value.trim() || null;
  }

  async function verifySlug() {
    const requestId = ++slugRequest.current;
    const normalized = slug.trim().toLowerCase();
    setSlugStatus("");
    setError("");
    if (!slugPattern.test(normalized)) {
      setError("O endereço deve ter de 3 a 40 caracteres, começar por uma letra, terminar em letra ou número e não usar hífens duplicados.");
      return;
    }
    if (normalized === resource.data?.slug) {
      setSlugStatus("available");
      return;
    }
    try {
      const result = await api<{ available: boolean }>(`/me/professional-space/slug-availability?slug=${encodeURIComponent(normalized)}`);
      if (requestId !== slugRequest.current) return;
      setSlugStatus(result.available ? "available" : "unavailable");
    } catch (cause) {
      setError(ErrorText(cause));
    }
  }

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!resource.data?.enabled || actionLock.current) return;
    const errors = spaceFormErrors(draft);
    setFieldErrors(errors);
    if (Object.keys(errors).length) { const first=Object.keys(errors)[0]; setSection(first === "slug" || first?.endsWith("Url") ? "presence" : first === "spaceName" || first === "registration" ? "identity" : "messages"); setError("Revise os campos destacados antes de salvar."); return; }
    const normalizedSlug = slug.trim().toLowerCase();
    if (normalizedSlug && !slugPattern.test(normalizedSlug)) {
      setError("O endereço deve ter de 3 a 40 caracteres, começar por uma letra, terminar em letra ou número e não usar hífens duplicados.");
      return;
    }
    actionLock.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    let settingsSaved = false;
    try {
      const saved = await api<ProfessionalSpace>("/me/professional-space", "PUT", {
        spaceName: spaceName.trim() || null,
        welcomeMessage: welcomeMessage.trim() || null,
        publicBio: publicBio.trim() || null,
        guidance: guidance.trim() || null,
        registration: registration.trim() || null,
        showCrp,
        showBio,
        active,
        siteUrl: optionalUrl(siteUrl),
        schedulingUrl: optionalUrl(schedulingUrl),
        whatsappUrl: optionalUrl(whatsappUrl),
        instagramUrl: optionalUrl(instagramUrl),
        accentTheme,
      });
      settingsSaved = true;
      resource.replace(saved);
      if (normalizedSlug && normalizedSlug !== resource.data.slug) {
        await api("/me/professional-slug", "PUT", { slug: normalizedSlug });
      } else if (!normalizedSlug && resource.data.slug) {
        await api("/me/professional-slug", "DELETE");
      }
      resource.replace({...saved, slug: normalizedSlug || null, hostname: normalizedSlug ? `${normalizedSlug}.${spaceDomain}` : null});
      setMessage("Espaço profissional atualizado.");
      setSlugStatus("");
    } catch (cause) {
      setError(settingsSaved ? `A identidade foi salva, mas o endereço não foi atualizado. ${ErrorText(cause)}` : ErrorText(cause));
    } finally {
      actionLock.current = false;
      setBusy(false);
    }
  }

  async function uploadLogo(file: File | undefined) {
    if (!file || !resource.data?.enabled || actionLock.current) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 524288) {
      setError("Use uma imagem PNG, JPG ou WebP de até 512 KB.");
      return;
    }
    actionLock.current = true;
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await request("/me/professional-space/logo", { method: "POST", body: file, headers: { "Content-Type": file.type } });
      const saved = await response.json() as ProfessionalSpace;
      setMessage("Imagem do espaço atualizada.");
      setLogoRevision((value) => value + 1);
      resource.replace({...resource.data, logoAvailable: saved.logoAvailable});
    } catch (cause) { setError(ErrorText(cause)); }
    finally { actionLock.current = false; setBusy(false); }
  }

  async function removeLogo() {
    if (!resource.data?.enabled || !resource.data.logoAvailable || actionLock.current) return;
    actionLock.current = true;
    setBusy(true); setError(""); setMessage("");
    try {
      const saved = await api<ProfessionalSpace>("/me/professional-space/logo", "DELETE");
      setMessage("Imagem removida.");
      setLogoRevision((value) => value + 1);
      resource.replace({...resource.data, logoAvailable: saved.logoAvailable});
    } catch (cause) { setError(ErrorText(cause)); }
    finally { actionLock.current = false; setBusy(false); }
  }

  const previewName = spaceName.trim() || professionalName;

  const logoUrl = `/api/backend/me/professional-space/logo?v=${logoRevision}`;
  const publicPreview = {professionalName,spaceName:previewName,welcomeMessage:welcomeMessage.trim() || null,publicBio:showBio ? publicBio.trim() || null : null,registration:showCrp ? registration.trim() || null : null,accentTheme,logoAvailable:resource.data?.logoAvailable ?? false,hostname:resource.data?.hostname ?? "",siteUrl:siteUrl || null,schedulingUrl:schedulingUrl || null,whatsappUrl:whatsappUrl || null,instagramUrl:instagramUrl || null};
  return (
    <>
      <Header
        eyebrow="IDENTIDADE PROFISSIONAL"
        title="Seu espaço profissional no Acolira"
        description="Crie um ambiente próprio para seus pacientes dentro do Acolira, mantendo a estrutura, a segurança e a identidade da plataforma."
      />
      <Resource {...resource} loadingVariant="form">
        {resource.data && <>
          {!resource.data.enabled && <Message><div className="row spread"><span>Seu plano atual não habilita o Espaço Profissional.</span><Button asChild variant="outline"><Link href="/app/assinatura">Ver planos</Link></Button></div></Message>}
          {error && <Message error>{error}</Message>}
          {message && <Message>{message}</Message>}
          <div className="professional-space-layout">
            <form className="stack professional-space-form" onSubmit={save} noValidate>
              <nav className="space-editor-tabs" aria-label="Seções da personalização">{[["identity","Identidade"],["appearance","Aparência"],["messages","Mensagens"],["presence","Presença digital"]].map(([key,label]) => <button key={key} type="button" aria-pressed={section === key} onClick={() => setSection(key!)}>{label}</button>)}</nav>
              <Card>
                <div className="card-title"><h2>Estado do espaço</h2><Globe2 size={19} aria-hidden="true" /></div>
                <SettingToggleRow
                  title="Espaço ativo"
                  description="Ao desativar, as configurações ficam salvas, mas a identidade profissional deixa de ser aplicada aos pacientes e ao endereço personalizado."
                  checked={active}
                  disabled={!resource.data.enabled || busy}
                  onToggle={() => setActive((value) => !value)}
                />
              </Card>

              <section hidden={section !== "identity"}>
              <Card className="professional-space-section">
                <div className="card-title"><h2>Identidade profissional</h2><Palette size={19} aria-hidden="true" /></div>
                <p className="hint">Profissional: <strong>{professionalName}</strong>. Para alterar seu nome, acesse Conta e privacidade.</p>
                <label>Nome do espaço<input value={spaceName} aria-invalid={Boolean(fieldErrors.spaceName)} aria-describedby="space-spaceName-help" onChange={(e) => setSpaceName(e.target.value)} maxLength={80} placeholder="Espaço de Marina" disabled={!resource.data.enabled || busy} /></label><small id="space-spaceName-help" className={fieldErrors.spaceName ? "field-error" : "hint"}>{fieldErrors.spaceName || `${spaceName.length}/80 caracteres`}</small>
                <label>CRP / registro profissional<input value={registration} aria-invalid={Boolean(fieldErrors.registration)} aria-describedby="space-registration-help" onChange={(e) => setRegistration(e.target.value)} maxLength={40} placeholder="Ex.: CRP 03/12345" disabled={!resource.data.enabled || busy} /></label><small id="space-registration-help" className={fieldErrors.registration ? "field-error" : "hint"}>{fieldErrors.registration || `${registration.length}/40 caracteres`}</small>
                <SettingToggleRow
                  title="Exibir registro na página pública"
                  description={registration.trim() ? "Mostra seu registro profissional na versão pública do espaço." : "Preencha seu registro profissional para liberar esta opção."}
                  checked={showCrp}
                  disabled={!resource.data.enabled || busy || !registration.trim()}
                  onToggle={() => setShowCrp((value) => !value)}
                />
              </Card>
              </section>
              <section hidden={section !== "appearance"}>
              <Card className="professional-space-section">
                <div className="card-title"><h2>Aparência</h2><Palette size={19} aria-hidden="true" /></div>
                <div><span className="field-label">Cor de destaque</span><div className="theme-options" role="group" aria-label="Cor de destaque">{themes.map((theme) => <button key={theme.id} type="button" className="theme-option" aria-pressed={accentTheme === theme.id} disabled={!resource.data?.enabled || busy} onClick={() => setAccentTheme(theme.id)}><span className="theme-swatch" style={{ background: accentForTheme(theme.id) }} /><span>{theme.label}</span></button>)}</div></div>
                <div className="card-title"><h3>Imagem</h3><ImageIcon size={17} aria-hidden="true" /></div>
                <p className="hint">Use seu logotipo ou uma foto de perfil em PNG, JPG ou WebP de até 512 KB. Trocar ou remover a imagem salva imediatamente, sem alterar os textos em edição.</p>
                <div className="row"><Button asChild variant="outline" aria-disabled={!resource.data.enabled || busy}><label className="file-button"><Upload size={17} />{resource.data.logoAvailable ? "Trocar imagem" : "Adicionar imagem"}<input type="file" accept="image/png,image/jpeg,image/webp" hidden disabled={!resource.data.enabled || busy} onChange={(e) => { const file=e.target.files?.[0]; e.target.value=""; void uploadLogo(file); }} /></label></Button>{resource.data.logoAvailable && <Button type="button" variant="ghost" disabled={!resource.data.enabled || busy} onClick={() => void removeLogo()}><Trash2 />Remover</Button>}</div>
              </Card>
              </section>

              <section hidden={section !== "messages"}>
              <Card className="professional-space-section">
                <div className="card-title"><h2>Mensagens e apresentação</h2></div>
                <label>Mensagem de boas-vindas<textarea value={welcomeMessage} aria-invalid={Boolean(fieldErrors.welcomeMessage)} aria-describedby="space-welcomeMessage-help" onChange={(e) => setWelcomeMessage(e.target.value)} maxLength={240} placeholder="Este é um espaço para acompanhar como você tem se sentido entre nossas sessões." disabled={!resource.data.enabled || busy} /></label><small id="space-welcomeMessage-help" className={fieldErrors.welcomeMessage ? "field-error" : "hint"}>{fieldErrors.welcomeMessage || `${welcomeMessage.length}/240 caracteres`}</small>
                <label>Breve apresentação pública<textarea value={publicBio} aria-invalid={Boolean(fieldErrors.publicBio)} aria-describedby="space-publicBio-help" onChange={(e) => setPublicBio(e.target.value)} maxLength={400} placeholder="Uma apresentação breve sobre seu trabalho." disabled={!resource.data.enabled || busy} /></label><small id="space-publicBio-help" className={fieldErrors.publicBio ? "field-error" : "hint"}>{fieldErrors.publicBio || `${publicBio.length}/400 caracteres`}</small>
                <SettingToggleRow
                  title="Exibir apresentação na página pública"
                  description="Mostra esse texto na versão pública do seu espaço profissional."
                  checked={showBio}
                  disabled={!resource.data.enabled || busy}
                  onToggle={() => setShowBio((value) => !value)}
                />

              </Card>
              </section>

              <section hidden={section !== "messages"}>
              <Card className="professional-space-section">
                <div className="card-title"><h2>Orientação para pacientes</h2></div>
                <p className="hint">Texto opcional exibido apenas no ambiente autenticado de pacientes vinculados.</p>
                <label>Orientação para o paciente<textarea value={guidance} aria-invalid={Boolean(fieldErrors.guidance)} aria-describedby="space-guidance-help" onChange={(e) => setGuidance(e.target.value)} maxLength={500} placeholder="Registre no seu ritmo os momentos que gostaria de retomar em nossa conversa." disabled={!resource.data.enabled || busy} /></label><small id="space-guidance-help" className={fieldErrors.guidance ? "field-error" : "hint"}>{fieldErrors.guidance || `${guidance.length}/500 caracteres`}</small>
              </Card>
              </section>

              <section hidden={section !== "presence"}>
              <Card className="professional-space-section">
                <div className="card-title"><h2>Endereço personalizado</h2><Globe2 size={19} aria-hidden="true" /></div>
                <label>Seu endereço<input value={slug} aria-invalid={Boolean(fieldErrors.slug)} aria-describedby="space-slug-help" onChange={(e) => { setSlug(e.target.value.toLowerCase()); slugRequest.current++; setSlugStatus(""); }} minLength={3} maxLength={40} pattern="[a-z](?![a-z0-9-]*--)[a-z0-9-]{1,38}[a-z0-9]" placeholder="marina" disabled={!resource.data.enabled || busy} /></label><small id="space-slug-help" className={fieldErrors.slug ? "field-error" : "hint"}>{fieldErrors.slug || `${slug.length}/40 caracteres`}</small>
                <strong>{slug ? `${slug}.${spaceDomain}` : `seunome.${spaceDomain}`}</strong>
                <div className="row space-slug-actions"><Button type="button" variant="outline" disabled={!resource.data.enabled || busy || !slug.trim()} onClick={() => void verifySlug()}>Verificar disponibilidade</Button>{slugStatus === "available" && <span className="hint status-inline positive-text">Endereço disponível.</span>}{slugStatus === "unavailable" && <span className="hint status-inline">Esse endereço já está sendo utilizado ou é reservado.</span>}</div>
                <p className="hint">Endereços usados anteriormente permanecem reservados para sua conta, mesmo depois de uma alteração.</p>
              </Card>
              </section>

              <section hidden={section !== "presence"}>
              <Card className="professional-space-section">
                <div className="card-title"><h2>Links profissionais</h2><ExternalLink size={18} aria-hidden="true" /></div>
                <p className="hint">Opcionais. Somente links HTTPS informados por você serão exibidos.</p>
                <label>Site<input type="url" value={siteUrl} aria-invalid={Boolean(fieldErrors.siteUrl)} aria-describedby="space-siteUrl-help" onChange={(e) => setSiteUrl(e.target.value)} maxLength={500} placeholder="https://seusite.com.br" disabled={!resource.data.enabled || busy} /></label><small id="space-siteUrl-help" className={fieldErrors.siteUrl ? "field-error" : "hint"}>{fieldErrors.siteUrl || `${siteUrl.length}/500 caracteres`}</small>
                <label>Agendamento<input type="url" value={schedulingUrl} aria-invalid={Boolean(fieldErrors.schedulingUrl)} aria-describedby="space-schedulingUrl-help" onChange={(e) => setSchedulingUrl(e.target.value)} maxLength={500} placeholder="https://..." disabled={!resource.data.enabled || busy} /></label><small id="space-schedulingUrl-help" className={fieldErrors.schedulingUrl ? "field-error" : "hint"}>{fieldErrors.schedulingUrl || `${schedulingUrl.length}/500 caracteres`}</small>
                <label>WhatsApp profissional<input type="url" value={whatsappUrl} aria-invalid={Boolean(fieldErrors.whatsappUrl)} aria-describedby="space-whatsappUrl-help" onChange={(e) => setWhatsappUrl(e.target.value)} maxLength={500} placeholder="https://wa.me/..." disabled={!resource.data.enabled || busy} /></label><small id="space-whatsappUrl-help" className={fieldErrors.whatsappUrl ? "field-error" : "hint"}>{fieldErrors.whatsappUrl || `${whatsappUrl.length}/500 caracteres`}</small>
                <label>Instagram profissional<input type="url" value={instagramUrl} aria-invalid={Boolean(fieldErrors.instagramUrl)} aria-describedby="space-instagramUrl-help" onChange={(e) => setInstagramUrl(e.target.value)} maxLength={500} placeholder="https://instagram.com/..." disabled={!resource.data.enabled || busy} /></label><small id="space-instagramUrl-help" className={fieldErrors.instagramUrl ? "field-error" : "hint"}>{fieldErrors.instagramUrl || `${instagramUrl.length}/500 caracteres`}</small>
              </Card>
              </section>

              <div className="professional-space-save"><span role="status">{dirty ? "Alterações não salvas" : "Configurações salvas"}</span><Button disabled={!resource.data.enabled || busy || !dirty}>{busy ? "Salvando…" : "Salvar alterações"}</Button></div>
              {!resource.data.enabled && <div className="locked-help"><Lock size={17} />As configurações permanecem protegidas até que o recurso esteja disponível no plano.</div>}
            </form>

            <aside className="stack professional-space-preview-column" aria-label="Prévia do espaço profissional">
              <div className="space-preview-controls">
                <h2>Veja como fica</h2>
                <p className="hint">A prévia acompanha sua edição. Os textos só mudam para pacientes após salvar.</p>
                <div className="row" role="group" aria-label="Experiência da prévia">
                  <Button type="button" variant="outline" aria-pressed={surface === "public"} onClick={() => setSurface("public")}>Página pública</Button>
                  <Button type="button" variant="outline" aria-pressed={surface === "patient"} onClick={() => setSurface("patient")}>Espaço do paciente</Button>
                </div>
                <div className="row" role="group" aria-label="Formato da prévia">
                  <Button type="button" variant="ghost" aria-pressed={device === "mobile"} onClick={() => setDevice("mobile")}>Celular</Button>
                  <Button type="button" variant="ghost" aria-pressed={device === "desktop"} onClick={() => setDevice("desktop")}>Desktop</Button>
                </div>
                {!active && <p className="hint">Espaço desativado. Esta prévia não publica suas alterações.</p>}
              </div>
              <div className={`space-live-preview ${device}`} aria-label="Resultado da personalização" onClickCapture={event => { event.preventDefault(); event.stopPropagation(); }}>
                {surface === "public" ? <ProfessionalSpacePublicFrame space={publicPreview} slug={resource.data.slug ?? "preview"} logoUrl={logoUrl} showWelcome showLinks preview><div className="professional-public-actions"><Button type="button">Entrar no meu espaço</Button></div></ProfessionalSpacePublicFrame> : <PatientProfessionalIdentity space={{...publicPreview,guidance:guidance.trim() || null}} logoUrl={logoUrl} />}
              </div>
              <Message>O Espaço Profissional personaliza identidade, contexto e orientações. Ele não altera permissões clínicas, vínculos ou regras de privacidade do Acolira.</Message>
            </aside>
          </div>
        </>}
      </Resource>
    </>
  );
}
