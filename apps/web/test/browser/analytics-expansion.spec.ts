import { test, expect, type Page } from "@playwright/test";
const id = "01996c00-0000-7000-8000-000000000111",
  emotion = "01996c00-0000-7000-8000-000000000005";
const frequency = {
  emotionId: emotion,
  code: "ANXIETY",
  name: "Ansiedade",
  count: 6,
  percentage: 100,
  meanIntensity: 3,
};
const daily = Array.from({ length: 7 }, (_, i) => ({
  date: `2020-01-${11 + i}`,
  coverage: "AVAILABLE",
  recordCount: i < 3 ? 2 : 0,
  meanIntensity: i < 3 ? 3 : null,
}));
const summary = {
  dataStatus: "HAS_RECORDS",
  recordCount: 6,
  daysWithRecords: 3,
  meanIntensity: 3,
  lastRecordedAt: "2020-01-13T12:00:00Z",
  frequencies: [frequency],
};
const window = {
  from: "2020-01-11T00:00:00Z",
  to: "2020-01-18T00:00:00Z",
  timezone: "UTC",
  days: 7,
  effectiveFrom: "2020-01-11T00:00:00Z",
  historyComplete: true,
  periodComplete: true,
};
const basic = {
  patientId: id,
  relationshipId: id,
  interpretation: "DESCRIPTIVE_ONLY",
  window,
  summary,
  daily,
  quality: {
    recordCount: 6,
    completeAccessibleDays: 7,
    daysWithRecords: 3,
    coveragePercentage: 42.8571,
    daysWithoutRecords: daily.slice(3).map((d) => d.date),
    partialDays: 0,
    minimumRecords: 5,
    minimumDays: 3,
    sufficientForPatterns: true,
  },
};
const advanced = {
  ...basic,
  timeline: [{ ...frequency, days: daily }],
  patterns: {
    status: "AVAILABLE",
    timezone: "UTC",
    heatmap: Array.from({ length: 168 }, (_, i) => ({
      weekday: Math.floor(i / 24),
      hour: i % 24,
      recordCount: i === 36 ? 6 : 0,
      meanIntensity: i === 36 ? 3 : null,
      accessibleOccurrences: 1,
    })),
    recurrences: [
      {
        emotionId: emotion,
        name: "Ansiedade",
        recordCount: 6,
        daysWithRecords: 3,
      },
    ],
  },
  variability: { status: "AVAILABLE", intensityStandardDeviation: 1 },
  previous: {
    window: { ...window, from: "2020-01-04T00:00:00Z", to: window.from },
    summary,
  },
  comparison: {
    status: "COMPARABLE",
    recordCountDelta: 0,
    meanIntensityDelta: 0,
    emotionShareChanges: [{ emotionId: emotion, percentagePointDelta: 0 }],
  },
  insights: [
    {
      id: "frequency",
      rule: "descriptive-v1:frequency",
      text: "Ansiedade aparece em 6 de 6 registros.",
      sampleSize: 6,
      days: 3,
    },
  ],
  contexts: [
    {
      tag: "WORK",
      recordCount: 6,
      daysWithRecords: 3,
      meanIntensity: 3,
      status: "AVAILABLE",
      frequencies: [frequency],
    },
  ],
  contextCoverage: {
    recordsWithSharedTags: 6,
    totalRecords: 6,
    minimumRecords: 3,
  },
  preparation: {
    sampleSize: 6,
    insights: [],
    questions: [
      "O que faz sentido para você ao olhar para os registros deste período?",
    ],
    limitations: ["Não inclui notas privadas."],
    activities: [],
  },
};
async function mock(page: Page, premium = true) {
  await page.route("**/api/backend/**", (route) => {
    const path = new URL(route.request().url()).pathname.replace(
      "/api/backend",
      "",
    );
    let json: unknown = [];
    if (path === "/me")
      json = {
        id,
        role: "PSYCHOLOGIST",
        displayName: "Profissional de teste",
        email: "teste@example.test",
        emailVerified: true,
      };
    else if (path === "/psychologist/patients")
      json = [{ id, displayName: "Paciente de teste", relationshipId: id }];
    else if (path.startsWith("/relationships/"))
      json = {
        id,
        status: "ACTIVE",
        startedAt: window.from,
        historyAccessFrom: "2019-01-01T00:00:00Z",
      };
    else if (path === "/subscriptions/me/entitlements")
      json = {
        ADVANCED_ANALYTICS: true,
        ADVANCED_REPORTS: premium,
        PDF_REPORTS: true,
      };
    else if (path.endsWith("/analytics/summary")) json = basic;
    else if (path.endsWith("/analytics/advanced"))
      json = premium
        ? advanced
        : {
            ...advanced,
            contexts: null,
            contextCoverage: null,
            preparation: null,
          };
    else if (path === "/emotions")
      json = [
        { id: emotion, code: "ANXIETY", name: "Ansiedade", variants: [] },
      ];
    else if (path === "/subscriptions/me")
      json = {
        id,
        status: "ACTIVE",
        plan_name: "Avançado",
        plan_code: "ADVANCED",
      };
    return route.fulfill({ json });
  });
}
for (const width of [390, 1280])
  test(`analytics views, missing days and layout at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await mock(page);
    await page.goto(`/app/pacientes/${id}`);
    await page.getByRole("tab", { name: "Indicadores", exact: true }).click();
    await page
      .getByRole("button", { name: "Análises avançadas", exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: "Qualidade dos dados" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Evolução", exact: true }).click();
    await expect(
      page.getByRole("img", { name: /Intensidade dos registros/ }),
    ).toBeVisible();
    await page
      .getByText("Consultar valores do gráfico", { exact: true })
      .click();
    await expect(
      page.getByRole("cell", { name: "14/01/2020", exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Padrões", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Quando os registros acontecem" }),
    ).toBeVisible();
    await expect
      .poll(() =>
        page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      )
      .toBeTruthy();
    await page
      .getByRole("button", { name: "Contextos e relações", exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: "Trabalho", exact: true }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "Preparar sessão", exact: true })
      .click();
    await expect(
      page.getByRole("heading", {
        name: "Perguntas para explorar em conjunto",
      }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Propor meta ao paciente" }),
    ).toBeVisible();
    if (process.env.ANALYTICS_QA_OUTPUT)
      await page.screenshot({
        path: `${process.env.ANALYTICS_QA_OUTPUT}/analytics-${width}.png`,
        fullPage: true,
      });
  });
test("professional plan does not display premium context data", async ({
  page,
}) => {
  await mock(page, false);
  await page.goto(`/app/pacientes/${id}`);
  await page.getByRole("tab", { name: "Indicadores", exact: true }).click();
  await page
    .getByRole("button", { name: "Análises avançadas", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Contextos e relações", exact: true })
    .click();
  await expect(
    page.getByText("Este recurso está disponível no plano Avançado.", {
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Trabalho", exact: true }),
  ).toHaveCount(0);
});
