import { createElement as h } from "react";
import { renderToStaticMarkup as html } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Button } from "@/shared/ui/Button/Button";
import { Chip } from "@/shared/ui/Chip/Chip";
import { Field } from "@/shared/ui/Field/Field";
import { Message } from "@/shared/ui/Message";
import { Switch } from "@/shared/ui/Switch/Switch";

describe("base de componentes Vínculo", () => {
  it("Chip expõe o estado em aria-pressed e marca o selecionado com texto", () => {
    expect(html(h(Chip, { selected: true }, "Raiva"))).toContain('aria-pressed="true"');
    expect(html(h(Chip, { selected: true }, "Raiva"))).toContain("✓");
    expect(html(h(Chip, {}, "Raiva"))).toContain('aria-pressed="false"');
  });

  it("Switch usa role=switch e liga a ajuda ao controle", () => {
    const out = html(h(Switch, { checked: true, onChange: () => {}, label: "Repetição", help: "Dias distintos" }));
    expect(out).toContain('role="switch"');
    expect(out).toContain("aria-describedby");
  });

  it("Field associa rótulo, e o erro substitui a ajuda", () => {
    const out = html(h(Field, { label: "Assunto", hint: "Curto", error: "Obrigatório" }));
    expect(out).toContain("<label");
    expect(out).toContain('aria-invalid="true"');
    expect(out).toContain("Obrigatório");
    expect(out).not.toContain("Curto");
  });

  it("Message mantém erro urgente e avisa sucesso e aviso sem urgência", () => {
    expect(html(h(Message, { error: true, children: "x" }))).toContain('role="alert"');
    const ok = html(h(Message, { tone: "success", children: "x" }));
    expect(ok).toContain("notice success");
    expect(ok).toContain('role="status"');
    expect(html(h(Message, { tone: "warning", children: "x" }))).toContain("notice warning");
  });

  it("Button em carregamento fica ocupado e desabilitado", () => {
    const out = html(h(Button, { loading: true }, "Salvar"));
    expect(out).toContain('aria-busy="true"');
    expect(out).toContain("disabled");
  });
});
