export type ProcessLocale = "en" | "es";
export type ProcessProduct = "spec-builder" | "test-plan-generator";
export type ProcessText = Record<ProcessLocale, string>;
const copy = (en: string, es: string): ProcessText => ({ en, es });

export interface ProcessStage {
  id: string;
  title: ProcessText;
  purpose: ProcessText;
  inputs: ProcessText[];
  outputs: ProcessText[];
  people: { role: string; contribution: ProcessText }[];
  otherTeams: ProcessText;
  humanDecision: ProcessText;
  spec: ProcessText;
  testPlan: ProcessText;
  sources: string[];
}

// Source-grounded process context, not project progress or an executable RACI.
// This file is shared verbatim by both independent PoC repositories.
export const processStages: ProcessStage[] = [
  {
    id: "inception",
    title: copy("Inception", "Ideación"),
    purpose: copy(
      "Define the need, initiative scope and priority in SDA.",
      "Define la necesidad, el alcance de la iniciativa y su prioridad en SDA.",
    ),
    inputs: [
      copy(
        "Business need, intended outcomes and known constraints",
        "Necesidad de negocio, resultados esperados y restricciones conocidas",
      ),
    ],
    outputs: [
      copy(
        "Business Vision and executive summary",
        "Business Vision y resumen ejecutivo",
      ),
      copy(
        "Prioritized initiative, scope and open decisions",
        "Iniciativa priorizada, alcance y decisiones pendientes",
      ),
    ],
    people: [
      {
        role: "Product Owner",
        contribution: copy(
          "Clarifies the business need, outcomes and functional scope.",
          "Concreta la necesidad de negocio, los resultados y el alcance funcional.",
        ),
      },
      {
        role: "Engineering Partner",
        contribution: copy(
          "Connects business and Systems for early technical context and staffing coordination.",
          "Conecta negocio y Systems para aportar contexto técnico inicial y coordinar la asignación de equipo.",
        ),
      },
      {
        role: "App Owner",
        contribution: copy(
          "Contributes application context when identified; unknown dependencies remain open.",
          "Aporta contexto de la aplicación cuando está identificado; las dependencias desconocidas siguen abiertas.",
        ),
      },
    ],
    otherTeams: copy(
      "SDA, Program Leader (Champ), business, Finance, Design & UX, R&IC, Systems and Legal.",
      "SDA, Program Leader (Champ), negocio, Finanzas, Design & UX, R&IC, Systems y Servicios Jurídicos.",
    ),
    humanDecision: copy(
      "Business and the relevant governance forums prioritize the initiative. The PoCs do not decide feasibility or staffing.",
      "Negocio y los foros correspondientes priorizan la iniciativa. Las PoC no deciden su viabilidad ni asignan equipo.",
    ),
    spec: copy(
      "Structures an initial idea, separates the problem from the proposed solution and records unknowns and participants.",
      "Estructura la idea inicial, separa el problema de la solución propuesta y registra lo desconocido y los participantes.",
    ),
    testPlan: copy(
      "A future consumer of the defined scope. It does not turn an early idea into approved test requirements.",
      "Recibirá el alcance definido. No convierte una idea inicial en requisitos de prueba aprobados.",
    ),
    sources: ["process", "roles", "ideation"],
  },
  {
    id: "analysis",
    title: copy("Analysis", "Evaluación de requerimientos"),
    purpose: copy(
      "Understand functional requirements and technical context to define the solution.",
      "Entiende los requerimientos funcionales y el contexto técnico para definir la solución.",
    ),
    inputs: [
      copy(
        "Business Vision, scope, source evidence and participant contributions",
        "Business Vision, alcance, evidencias y aportaciones de participantes",
      ),
    ],
    outputs: [
      copy(
        "Analysis Document with functional use cases, rules and open questions",
        "Documento de Análisis con casos de uso funcionales, reglas y preguntas pendientes",
      ),
      copy(
        "Decision Framework / HARE and GO or DEEP path, as applicable",
        "Decision Framework / HARE y ruta GO o DEEP, según corresponda",
      ),
      copy(
        "Solution model (MSA), security and infrastructure designs where applicable",
        "Modelo de solución (MSA), diseños de seguridad e infraestructura cuando correspondan",
      ),
    ],
    people: [
      {
        role: "Product Owner",
        contribution: copy(
          "Resolves business rules and functional scope with the principal App Owner.",
          "Resuelve reglas de negocio y alcance funcional con el App Owner principal.",
        ),
      },
      {
        role: "App Owner / Tech Lead",
        contribution: copy(
          "Leads technical understanding and consolidates the analysis. One person may hold both roles.",
          "Lidera el entendimiento técnico y consolida el análisis. Una persona puede desempeñar ambos roles.",
        ),
      },
      {
        role: "Secondary App Owner",
        contribution: copy(
          "Contributes constraints and dependencies from other affected applications.",
          "Aporta restricciones y dependencias de otras aplicaciones afectadas.",
        ),
      },
      {
        role: "Solutions Architect",
        contribution: copy(
          "Participates where required, including DEEP analysis. The PoC does not assign the GO/DEEP path.",
          "Participa cuando corresponde, incluido el análisis DEEP. La PoC no asigna la ruta GO/DEEP.",
        ),
      },
    ],
    otherTeams: copy(
      "Information Security, Infrastructure & IT Ops, R&IC, Legal, Design & UX and Operations, as required.",
      "Information Security, Infrastructure & IT Ops, R&IC, Servicios Jurídicos, Design & UX y Operations, según se requiera.",
    ),
    humanDecision: copy(
      "Business decisions and specialist findings stay attributable. A generated document or quality score is not an approval.",
      "Las decisiones de negocio y los hallazgos de especialistas conservan su autoría. Un documento generado o una puntuación no son una aprobación.",
    ),
    spec: copy(
      "Primary focus: source-backed drafting, clarification, editing, quality review and human approval; exports include the consolidated Analysis Document.",
      "Foco principal: redacción con fuentes, aclaraciones, edición, revisión de calidad y aprobación humana; las exportaciones incluyen el Documento de Análisis consolidado.",
    ),
    testPlan: copy(
      "Uses the approved requirements as input. A new business rule found during test review must return to its owner and the source document.",
      "Usa los requisitos aprobados como entrada. Una regla nueva detectada al revisar pruebas debe volver a su responsable y al documento fuente.",
    ),
    sources: ["process", "analysis", "roles"],
  },
  {
    id: "design",
    title: copy("Setup & Design", "Diseño"),
    purpose: copy(
      "Prepare application design and the test strategy for the functionality.",
      "Prepara el diseño aplicativo y la estrategia de pruebas de la funcionalidad.",
    ),
    inputs: [
      copy(
        "Analysis, solution model (MSA), participating applications and applicable standards",
        "Análisis, modelo de solución (MSA), aplicaciones participantes y estándares aplicables",
      ),
    ],
    outputs: [
      copy(
        "Application documentation and initial features in Jira",
        "Documentación aplicativa y funcionalidades iniciales en Jira",
      ),
      copy(
        "Test Strategy and Plan (EPP)",
        "Estrategia y Plan de Pruebas (EPP)",
      ),
    ],
    people: [
      {
        role: "App Owner / Secondary App Owner",
        contribution: copy(
          "Identify affected applications, interfaces and test dependencies.",
          "Identifican aplicaciones, interfaces y dependencias de prueba afectadas.",
        ),
      },
      {
        role: "QA Coach",
        contribution: copy(
          "When assigned, supports test definition and discusses scope with Service Owner, App Owner and Product Owner.",
          "Cuando está asignado, acompaña la definición de pruebas y revisa el alcance con Service Owner, App Owner y Product Owner.",
        ),
      },
      {
        role: "Service Owner",
        contribution: copy(
          "Contributes service scope and operational context for the test strategy.",
          "Aporta el alcance del servicio y el contexto operativo para la estrategia de pruebas.",
        ),
      },
      {
        role: "Scrum Master",
        contribution: copy(
          "Coordinates dependencies and pending contributions without deciding business rules.",
          "Coordina dependencias y aportaciones pendientes sin decidir las reglas de negocio.",
        ),
      },
    ],
    otherTeams: copy(
      "Systems, Design & UX, Data, BEx teams, Finance (accounting architecture) and Strategy Performance & Control.",
      "Systems, Design & UX, Data, equipos BEx, Finanzas (arquitectura contable) y Strategy Performance & Control.",
    ),
    humanDecision: copy(
      "People confirm scope, applicability and exceptions. An ordinary PoC QA decision does not replace bank sign-offs for test non-applicability.",
      "Las personas confirman alcance, aplicabilidad y excepciones. Una decisión de QA de la PoC no sustituye las firmas del banco para declarar pruebas no aplicables.",
    ),
    spec: copy(
      "Provides the approved functional baseline and its decisions. Architecture and solution design remain with the relevant teams.",
      "Aporta la base funcional aprobada y sus decisiones. La arquitectura y el diseño de solución siguen a cargo de los equipos correspondientes.",
    ),
    testPlan: copy(
      "Primary entry point: compares the approved requirements with Xray exports, classifies coverage, proposes tests and prepares an EPP export for review.",
      "Entrada principal: compara requisitos aprobados con exportaciones de Xray, clasifica cobertura, propone pruebas y prepara una exportación EPP para revisión.",
    ),
    sources: ["process", "testing", "epp"],
  },
  {
    id: "construction",
    title: copy("Construction", "Desarrollo"),
    purpose: copy(
      "Build components, prepare environments and document and run unit tests.",
      "Construye componentes, prepara ambientes y documenta y ejecuta pruebas unitarias.",
    ),
    inputs: [
      copy(
        "Application design, user stories and EPP",
        "Diseño aplicativo, historias de usuario y EPP",
      ),
    ],
    outputs: [
      copy(
        "Refined features / user stories, developed components, documented test cases and an updated EPP",
        "Funcionalidades / historias de usuario refinadas, componentes desarrollados, casos de prueba documentados y EPP actualizado",
      ),
    ],
    people: [
      {
        role: "Development Team",
        contribution: copy(
          "Builds the functionality and creates or refines Xray cases from Product Owner definitions.",
          "Construye la funcionalidad y crea o refina casos en Xray a partir de las definiciones del Product Owner.",
        ),
      },
      {
        role: "App Owner / Tech Lead",
        contribution: copy(
          "Coordinates application changes and technical dependencies.",
          "Coordina cambios de la aplicación y dependencias técnicas.",
        ),
      },
      {
        role: "QA Coach / Scrum Master",
        contribution: copy(
          "Support test quality and coordinate the work and outstanding dependencies.",
          "Acompañan la calidad de las pruebas y coordinan el trabajo y las dependencias pendientes.",
        ),
      },
    ],
    otherTeams: copy(
      "Systems, Architecture, Data, Information Security, Infrastructure & IT Ops and BEx teams.",
      "Systems, Architecture, Data, Information Security, Infrastructure & IT Ops y equipos BEx.",
    ),
    humanDecision: copy(
      "The development team owns implementation and execution. Neither PoC runs generated tests or writes automation scripts.",
      "El equipo de desarrollo se encarga de implementar y ejecutar. Ninguna PoC ejecuta las pruebas generadas ni escribe scripts de automatización.",
    ),
    spec: copy(
      "Keeps the functional baseline available. Changed requirements use the existing version and review cycle.",
      "Mantiene disponible la base funcional. Los cambios de requisitos pasan por el ciclo de versiones y revisión existente.",
    ),
    testPlan: copy(
      "Supports incremental test design, QA decisions and requirement-to-test traceability as scope changes.",
      "Apoya el diseño incremental de pruebas, las decisiones de QA y la trazabilidad requisito-prueba cuando cambia el alcance.",
    ),
    sources: ["process", "testing", "epp"],
  },
  {
    id: "test",
    title: copy("Test", "Pruebas E2E"),
    purpose: copy(
      "Validate the functionality through the quality environment with the applicable test types.",
      "Valida la funcionalidad hasta el ambiente de calidad con los tipos de prueba aplicables.",
    ),
    inputs: [
      copy(
        "Developed functionality, test cases, environments and EPP",
        "Funcionalidad desarrollada, casos de prueba, ambientes y EPP",
      ),
    ],
    outputs: [
      copy(
        "Execution evidence and an updated EPP before release",
        "Evidencias de ejecución y EPP actualizado antes de liberar",
      ),
    ],
    people: [
      {
        role: "Development Team / QA Coach",
        contribution: copy(
          "The team executes tests; QA Coach supports quality when assigned. A test factory may participate where arranged.",
          "El equipo ejecuta pruebas; QA Coach acompaña la calidad cuando está asignado. Puede participar una fábrica de pruebas cuando se acuerde.",
        ),
      },
      {
        role: "Product Owner / App Owner",
        contribution: copy(
          "Clarify expected behavior and assess findings against the agreed scope.",
          "Aclaran el comportamiento esperado y revisan hallazgos frente al alcance acordado.",
        ),
      },
      {
        role: "Risk Control Assurer / Risk Control Specialist",
        contribution: copy(
          "Contribute the applicable risk and control reviews; this map does not infer their acceptance.",
          "Aportan las revisiones de riesgo y control aplicables; este mapa no infiere su aceptación.",
        ),
      },
    ],
    otherTeams: copy(
      "Systems, Architecture, Data, Information Security, BEx teams, R&IC and Operations.",
      "Systems, Architecture, Data, Information Security, equipos BEx, R&IC y Operations.",
    ),
    humanDecision: copy(
      "Plan approval is not proof that tests passed. Xray execution results and release controls remain outside the PoC.",
      "Aprobar el plan no demuestra que las pruebas hayan pasado. Los resultados de ejecución en Xray y los controles de liberación quedan fuera de la PoC.",
    ),
    spec: copy(
      "Provides requirements and recorded decisions for interpreting test findings.",
      "Aporta requisitos y decisiones registradas para interpretar hallazgos de prueba.",
    ),
    testPlan: copy(
      "Provides a human-reviewed plan, quality assessment and traceability for execution preparation. It does not produce execution evidence or write to Xray.",
      "Aporta un plan revisado por una persona, evaluación de calidad y trazabilidad para preparar la ejecución. No produce evidencias de ejecución ni escribe en Xray.",
    ),
    sources: ["process", "testing", "epp"],
  },
  {
    id: "delivery",
    title: copy("Delivery", "Delegación a BEx"),
    purpose: copy(
      "Transfer productive functionality and its supporting knowledge to BEx teams.",
      "Traspasa la funcionalidad productiva y el conocimiento que la respalda a los equipos BEx.",
    ),
    inputs: [
      copy(
        "Functionality, application documentation, test evidence and delegation checklist",
        "Funcionalidad, documentación aplicativa, evidencias de prueba y lista de delegación",
      ),
    ],
    outputs: [
      copy(
        "Understanding sessions, updated documentation and BEx acceptance for the relevant installation",
        "Sesiones de entendimiento, documentación actualizada y visto bueno de BEx para la instalación correspondiente",
      ),
    ],
    people: [
      {
        role: "App Owner / Service Owner",
        contribution: copy(
          "Provide application and service knowledge for the handover.",
          "Aportan el conocimiento de la aplicación y del servicio para el traspaso.",
        ),
      },
      {
        role: "BEx / Service Reliability Lead",
        contribution: copy(
          "Receive operational context and follow the applicable delegation and continuity controls.",
          "Reciben el contexto operativo y siguen los controles aplicables de delegación y continuidad.",
        ),
      },
    ],
    otherTeams: copy(
      "Systems, Architecture, Security, Data, Infrastructure and Operations.",
      "Systems, Architecture, Seguridad, Data, Infraestructura y Operations.",
    ),
    humanDecision: copy(
      "BEx acceptance and the delegation declaration remain bank controls, including per-installation requirements.",
      "El visto bueno de BEx y la declaración de delegación siguen siendo controles del banco, incluidos los requisitos por instalación.",
    ),
    spec: copy(
      "Its approved documents can support knowledge transfer. It does not issue BEx acceptance.",
      "Sus documentos aprobados pueden apoyar el traspaso de conocimiento. No emite el visto bueno de BEx.",
    ),
    testPlan: copy(
      "Its reviewed plan can accompany the handover; execution evidence must come from the executing teams.",
      "Su plan revisado puede acompañar el traspaso; las evidencias de ejecución deben venir de los equipos ejecutores.",
    ),
    sources: ["process", "roles"],
  },
  {
    id: "operations",
    title: copy("Operations", "Gestión de cambios"),
    purpose: copy(
      "Manage the change and installation of the functionality in production.",
      "Gestiona el cambio y la instalación de la funcionalidad en producción.",
    ),
    inputs: [
      copy(
        "Change request (CRQ), required approvals, installation / test / rollback plans",
        "Solicitud de cambio (CRQ), vistos buenos requeridos y planes de instalación / pruebas / retorno",
      ),
    ],
    outputs: [
      copy(
        "Implemented and closed change, production functionality and warranty follow-up",
        "Cambio implementado y cerrado, funcionalidad productiva y seguimiento de garantía",
      ),
    ],
    people: [
      {
        role: "Product Owner / Reliability",
        contribution: copy(
          "Contribute the required business and reliability approvals for change management.",
          "Aportan los vistos buenos de negocio y confiabilidad requeridos para gestionar el cambio.",
        ),
      },
      {
        role: "Infrastructure & IT Ops / Systems",
        contribution: copy(
          "Manage implementation and the applicable production change controls.",
          "Gestionan la implementación y los controles de cambio productivo aplicables.",
        ),
      },
    ],
    otherTeams: copy(
      "Change committee for critical services; branches, contact center and Operations as applicable.",
      "Comité de cambios para servicios críticos; sucursales, centro de contacto y Operations según corresponda.",
    ),
    humanDecision: copy(
      "CRQ authorization, production release and warranty controls remain in the bank's change process and Helix.",
      "La autorización de la CRQ, la liberación a producción y los controles de garantía siguen en el proceso de cambios del banco y en Helix.",
    ),
    spec: copy(
      "Retains the reviewed functional documentation. It does not authorize or deploy changes.",
      "Conserva la documentación funcional revisada. No autoriza ni despliega cambios.",
    ),
    testPlan: copy(
      "Retains the approved plan version. It does not execute production checks or manage incidents.",
      "Conserva la versión aprobada del plan. No ejecuta comprobaciones productivas ni gestiona incidentes.",
    ),
    sources: ["process"],
  },
];

export const processReferences = [
  {
    id: "ideation",
    title: "261103_Consolidated Transcripts_v2",
    locator: copy(
      "AI Process, paragraphs 4375–4383: early idea structuring before requirements evaluation.",
      "AI Process, párrafos 4375–4383: estructuración temprana de ideas antes de la evaluación de requerimientos.",
    ),
  },
  {
    id: "process",
    title: "[DevX] Processes - OW octubre2026",
    locator: copy(
      "Slides 4 and 6: activities, participants, deliverables and seven SDLC steps.",
      "Diapositivas 4 y 6: actividades, participantes, entregables y siete pasos del SDLC.",
    ),
  },
  {
    id: "analysis",
    title: "Guía Proceso Fase Análisis v3",
    locator: copy(
      "Pages 5, 10 and 14–16: participants, functional analysis and GO / DEEP paths.",
      "Páginas 5, 10 y 14–16: participantes, análisis funcional y rutas GO / DEEP.",
    ),
  },
  {
    id: "roles",
    title:
      "261103_BBVA_Executive_Glossary_v1 / 261103_Consolidated Transcripts_v2",
    locator: copy(
      "Glossary: App Owner, Product Owner, Engineering Partner, BEx, RCA and RCS. Interviews: functional requirements and Herramienta Única, paragraphs 939–972 and 4755–4767.",
      "Glosario: App Owner, Product Owner, Engineering Partner, BEx, RCA y RCS. Entrevistas: requerimientos funcionales y Herramienta Única, párrafos 939–972 y 4755–4767.",
    ),
  },
  {
    id: "testing",
    title: "261103_Consolidated Transcripts_v2",
    locator: copy(
      "Testing interview, 26 October: paragraphs 2417–2438 and 2514–2583.",
      "Entrevista Testing, 26 de octubre: párrafos 2417–2438 y 2514–2583.",
    ),
  },
  {
    id: "epp",
    title: "EPP / SDATOOL 52195, 50669, 51030, 53018, 52291",
    locator: copy(
      "Instruction and Test Strategy and Plan sheets; application / specialist sheets. SDATOOL 51030, Testing sheet: C204 references. No standalone C204 template was supplied.",
      "Hojas Instructivo y Estrategia y Plan de Pruebas; hojas de aplicaciones / especialistas. SDATOOL 51030, hoja Testing: referencias C204. No se recibió una plantilla C204 independiente.",
    ),
  },
];

export function initialProcessStage(product: ProcessProduct): string {
  return product === "spec-builder" ? "analysis" : "design";
}

export function processSupport(
  product: ProcessProduct,
  stageId: string,
): "primary" | "support" | "context" {
  if (product === "spec-builder")
    return stageId === "analysis"
      ? "primary"
      : stageId === "inception"
        ? "support"
        : "context";
  return stageId === "design"
    ? "primary"
    : stageId === "construction" || stageId === "test"
      ? "support"
      : "context";
}
