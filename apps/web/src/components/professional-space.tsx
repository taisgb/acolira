"use client";
import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { ExternalLink, Globe2, ImageIcon, Lock, Palette, Trash2, Upload } from "lucide-react";
import { api, request } from "@/lib/api";
import type { AccentTheme, ProfessionalSpace } from "@/lib/types";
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

export function ProfessionalSpaceSettings() {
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

  useEffect(() => {
    if (!resource.data) return;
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
      setSlugStatus(result.available ? "available" : "unavailable");
    } catch (cause) {
      setError(ErrorText(cause));
    }
  }

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!resource.data?.enabled) return;
    const normalizedSlug = slug.trim().toLowerCase();
    if (normalizedSlug && !slugPattern.test(normalizedSlug)) {
      setError("O endereço deve ter de 3 a 40 caracteres, começar por uma letra, terminar em letra ou número e não usar hífens duplicados.");
      return;
    }
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await api<ProfessionalSpace>("/me/professional-space", "PUT", {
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
      if (normalizedSlug && normalizedSlug !== resource.data.slug) {
        await api("/me/professional-slug", "PUT", { slug: normalizedSlug });
      } else if (!normalizedSlug && resource.data.slug) {
        await api("/me/professional-slug", "DELETE");
      }
      setMessage("Espaço profissional atualizado.");
      setSlugStatus("");
      resource.reload();
    } catch (cause) {
      setError(ErrorText(cause));
    } finally {
      setBusy(false);
    }
  }

  async function uploadLogo(file: File | undefined) {
    if (!file || !resource.data?.enabled) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 524288) {
      setError("Use uma imagem PNG, JPG ou WebP de até 512 KB.");
      return;
    }
    setBusy(true); setError(""); setMessage("");
    try {
      await request("/me/professional-space/logo", { method: "POST", body: file, headers: { "Content-Type": file.type } });
      setMessage("Imagem do espaço atualizada.");
      setLogoRevision((value) => value + 1);
      resource.reload();
    } catch (cause) { setError(ErrorText(cause)); }
    finally { setBusy(false); }
  }

  async function removeLogo() {
    if (!resource.data?.enabled || !resource.data.logoAvailable) return;
    setBusy(true); setError(""); setMessage("");
    try {
      await api("/me/professional-space/logo", "DELETE");
      setMessage("Imagem removida.");
      setLogoRevision((value) => value + 1);
      resource.reload();
    } catch (cause) { setError(ErrorText(cause)); }
    finally { setBusy(false); }
  }

  const selectedTheme = themes.find((theme) => theme.id === accentTheme) ?? themes[0];
  const previewName = spaceName.trim() || "Seu espaço profissional";
  const previewMessage = welcomeMessage.trim() || "Um espaço para acompanhar seu cuidado entre as sessões.";

  return (
    <>
      <Header
        eyebrow="IDENTIDADE PROFISSIONAL"
        title="Seu espaço profissional no Acolira"
        description="Crie um ambiente próprio para seus pacientes dentro do Acolira, mantendo a estrutura, a segurança e a identidade da plataforma."
      />
      <Resource {...resource}>
        {resource.data && <>
          {!resource.data.enabled && <Message><div className="row spread"><span>O Espaço Profissional está disponível no Plano Avançado.</span><Button asChild variant="outline"><Link href="/app/assinatura">Ver planos</Link></Button></div></Message>}
          {error && <Message error>{error}</Message>}
          {message && <Message>{message}</Message>}
          <div className="grid-equal" style={{ marginTop: 20 }}>
            <form className="stack" onSubmit={save}>
              <Card>
                <div className="card-title"><h2>Estado do espaço</h2><Globe2 size={19} /></div>
                <label className="row" style={{ alignItems: "center" }}>
                  <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} disabled={!resource.data.enabled || busy} />
                  <span><strong>Espaço ativo</strong><br /><span className="hint">Ao desativar, as configurações ficam salvas, mas a identidade profissional deixa de ser aplicada aos pacientes e ao endereço personalizado.</span></span>
                </label>
              </Card>

              <Card>
                <div className="card-title"><h2>Identidade</h2><Palette size={19} /></div>
                <label>Nome do espaço<input value={spaceName} onChange={(e) => setSpaceName(e.target.value)} maxLength={80} placeholder="Espaço de Marina" disabled={!resource.data.enabled || busy} /></label>
                <div><span className="field-label">Cor de destaque</span><div className="theme-options" role="radiogroup" aria-label="Cor de destaque">{themes.map((theme) => <button key={theme.id} type="button" className="theme-option" role="radio" aria-checked={accentTheme === theme.id} disabled={!resource.data.enabled || busy} onClick={() => setAccentTheme(theme.id)}><span className="theme-swatch" style={{ background: theme.color }} /><span>{theme.label}</span></button>)}</div></div>
                <div className="card-title"><h3>Imagem</h3><ImageIcon size={17} /></div>
                <p className="hint">PNG, JPG ou WebP de até 512 KB.</p>
                <div className="row"><Button asChild variant="outline" aria-disabled={!resource.data.enabled || busy}><label className="file-button"><Upload size={17} />{resource.data.logoAvailable ? "Trocar imagem" : "Adicionar imagem"}<input type="file" accept="image/png,image/jpeg,image/webp" hidden disabled={!resource.data.enabled || busy} onChange={(e) => void uploadLogo(e.target.files?.[0])} /></label></Button>{resource.data.logoAvailable && <Button type="button" variant="ghost" disabled={!resource.data.enabled || busy} onClick={() => void removeLogo()}><Trash2 />Remover</Button>}</div>
              </Card>

              <Card>
                <div className="card-title"><h2>Apresentação</h2></div>
                <label>Mensagem de boas-vindas<textarea value={welcomeMessage} onChange={(e) => setWelcomeMessage(e.target.value)} maxLength={240} placeholder="Este é um espaço para acompanhar como você tem se sentido entre nossas sessões." disabled={!resource.data.enabled || busy} /></label>
                <label>Breve apresentação pública<textarea value={publicBio} onChange={(e) => setPublicBio(e.target.value)} maxLength={400} placeholder="Uma apresentação breve sobre seu trabalho." disabled={!resource.data.enabled || busy} /></label>
                <label className="row"><input type="checkbox" checked={showBio} onChange={(e) => setShowBio(e.target.checked)} disabled={!resource.data.enabled || busy} />Exibir apresentação na página pública</label>
                <label>CRP / registro profissional<input value={registration} onChange={(e) => setRegistration(e.target.value)} maxLength={40} placeholder="Ex.: CRP 03/12345" disabled={!resource.data.enabled || busy} /></label>
                <label className="row"><input type="checkbox" checked={showCrp} onChange={(e) => setShowCrp(e.target.checked)} disabled={!resource.data.enabled || busy || !registration.trim()} />Exibir registro na página pública</label>
              </Card>

              <Card>
                <div className="card-title"><h2>Orientação para pacientes</h2></div>
                <p className="hint">Texto opcional exibido apenas no ambiente autenticado de pacientes vinculados.</p>
                <textarea value={guidance} onChange={(e) => setGuidance(e.target.value)} maxLength={500} placeholder="Durante esta semana, tente registrar principalmente os momentos em que perceber mudanças mais intensas de humor." disabled={!resource.data.enabled || busy} />
              </Card>

              <Card>
                <div className="card-title"><h2>Endereço</h2><Globe2 size={19} /></div>
                <label>Identificador<input value={slug} onChange={(e) => { setSlug(e.target.value.toLowerCase()); setSlugStatus(""); }} minLength={3} maxLength={40} pattern="[a-z](?![a-z0-9-]*--)[a-z0-9-]{1,38}[a-z0-9]" placeholder="marina" disabled={!resource.data.enabled || busy} /></label>
                <strong>{slug ? `${slug}.${spaceDomain}` : `seunome.${spaceDomain}`}</strong>
                <div className="row"><Button type="button" variant="outline" disabled={!resource.data.enabled || busy || !slug.trim()} onClick={() => void verifySlug()}>Verificar disponibilidade</Button>{slugStatus === "available" && <span className="hint">Endereço disponível.</span>}{slugStatus === "unavailable" && <span className="hint">Esse endereço já está sendo utilizado ou é reservado.</span>}</div>
                <p className="hint">Endereços usados anteriormente permanecem reservados para sua conta, mesmo depois de uma alteração.</p>
              </Card>

              <Card>
                <div className="card-title"><h2>Links profissionais</h2><ExternalLink size={18} /></div>
                <p className="hint">Opcionais. Somente links HTTPS informados por você serão exibidos.</p>
                <label>Site<input type="url" value={siteUrl} onChange={(e) => setSiteUrl(e.target.value)} maxLength={500} placeholder="https://seusite.com.br" disabled={!resource.data.enabled || busy} /></label>
                <label>Agendamento<input type="url" value={schedulingUrl} onChange={(e) => setSchedulingUrl(e.target.value)} maxLength={500} placeholder="https://..." disabled={!resource.data.enabled || busy} /></label>
                <label>WhatsApp profissional<input type="url" value={whatsappUrl} onChange={(e) => setWhatsappUrl(e.target.value)} maxLength={500} placeholder="https://wa.me/..." disabled={!resource.data.enabled || busy} /></label>
                <label>Instagram profissional<input type="url" value={instagramUrl} onChange={(e) => setInstagramUrl(e.target.value)} maxLength={500} placeholder="https://instagram.com/..." disabled={!resource.data.enabled || busy} /></label>
              </Card>

              <Button disabled={!resource.data.enabled || busy}>{busy ? "Salvando…" : "Salvar espaço profissional"}</Button>
              {!resource.data.enabled && <div className="locked-help"><Lock size={17} />As configurações permanecem protegidas até que o recurso esteja disponível no plano.</div>}
            </form>

            <div className="stack">
              <Card className="space-preview">
                <div className="eyebrow">PRÉVIA PARA PACIENTES</div>
                <div className="space-preview-mark" style={{ borderColor: selectedTheme.color }}>{resource.data.logoAvailable ? <span key={logoRevision} className="space-image" style={{ backgroundImage: `url('/api/backend/me/professional-space/logo?v=${logoRevision}')` }} role="img" aria-label="Imagem do espaço" /> : <span style={{ color: selectedTheme.color }}>{previewName.slice(0, 2).toUpperCase()}</span>}</div>
                <h2>{previewName}</h2>
                {showCrp && registration.trim() && <small>{registration.trim()}</small>}
                <p>{previewMessage}</p>
                {showBio && publicBio.trim() && <p className="hint">{publicBio.trim()}</p>}
                {guidance.trim() && <div className="welcome-card"><strong>Orientação para você</strong><p>{guidance.trim()}</p></div>}
                <div className="space-preview-accent" style={{ background: selectedTheme.color }} />
                <small>Tecnologia Acolira</small>
              </Card>
              <Message>O Espaço Profissional personaliza identidade, contexto e orientações. Ele não altera permissões clínicas, vínculos ou regras de privacidade do Acolira.</Message>
            </div>
          </div>
        </>}
      </Resource>
    </>
  );
}
