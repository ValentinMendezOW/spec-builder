import { describe, expect, it } from "vitest";
import { interfaceText } from "@/lib/ux/interface-copy";

// These are authored operation messages, not saved answers or generated content.
const noticesAndFallbacks = [
  ["The project could not be loaded.", "No se pudo cargar el proyecto."],
  ["The source could not be added.", "No se pudo añadir la fuente."],
  ["Source added and safely extracted.", "Fuente añadida y extraída."],
  ["Your input could not be saved.", "No se pudo guardar la información."],
  [
    "Reviewed discovery decisions recorded. Remaining blockers still require their own resolution.",
    "Decisiones revisadas registradas. Los bloqueos restantes necesitan su propia resolución.",
  ],
  [
    "Stakeholder input saved. Review the discovery questions before drafting.",
    "Aportación guardada. Revisa las preguntas de descubrimiento antes de redactar.",
  ],
  [
    "Feedback saved for this draft version.",
    "Comentarios guardados para esta versión.",
  ],
  [
    "Run the quality review and apply any required revision before approval.",
    "Ejecuta la revisión de calidad y aplica los cambios necesarios antes de aprobar.",
  ],
  [
    "The AI agent could not draft an answer.",
    "El agente no pudo preparar una respuesta.",
  ],
  [
    "The AI agent returned an empty suggestion.",
    "El agente devolvió una propuesta vacía.",
  ],
  [
    "New contradictory input needs clarification before the draft can be generated.",
    "Es necesario aclarar las nuevas contradicciones antes de generar el borrador.",
  ],
  [
    "AI pass complete. Review the remaining owner decisions.",
    "Revisión del agente completada. Revisa las decisiones pendientes de los responsables.",
  ],
  [
    "New version started. Review the updated scope, source evidence, and stakeholder input before drafting.",
    "Nueva versión iniciada. Revisa el alcance, las fuentes y las aportaciones antes de redactar.",
  ],
  [
    "The demo source pack is unavailable.",
    "El conjunto de fuentes de demostración no está disponible.",
  ],
  [
    "No safe automated edit is available. Review the open findings and record a human decision.",
    "No hay una corrección automática segura disponible. Revisa los hallazgos abiertos y registra una decisión humana.",
  ],
  [
    "The next BRD will be generated in the selected language.",
    "El siguiente BRD se generará en el idioma seleccionado.",
  ],
  [
    "Document language is independent of the interface. Saved versions keep their original content.",
    "El idioma del documento es independiente de la interfaz. Las versiones guardadas conservan su contenido original.",
  ],
] as const;

const actions = [
  ["Run Readiness", "Análisis de fuentes"],
  ["Answer Clarification", "Registro de respuesta"],
  ["Generate BRD", "Generación del BRD"],
  ["Run Review", "Revisión de calidad"],
  ["Apply Revision", "Aplicación de cambios"],
  ["Save BRD", "Guardado del BRD"],
  ["Approve BRD", "Aprobación del BRD"],
  ["Generate Jira", "Generación de Jira"],
  ["Jira Dry Run", "Simulación de Jira"],
  ["Override Blocker", "Autorización de borrador"],
  ["Resolve Intake Blocker", "Resolución del bloqueo"],
  ["Reset Demo", "Restablecimiento"],
  ["Start New Version", "Inicio de nueva versión"],
  ["Set Document Language", "Configuración del idioma del documento"],
] as const;

describe("authored operation messages follow the interface language", () => {
  it("localizes the authored validation prefix while keeping field diagnostics literal", () => {
    const message =
      "Request validation failed. projectName: Keep Alpha / original wording";
    expect(interfaceText("es", message)).toBe(
      "La solicitud no supera la validación. projectName: Keep Alpha / original wording",
    );
    expect(interfaceText("en", message)).toBe(message);
  });
  it.each(noticesAndFallbacks)(
    "localizes the operation message %s",
    (english, spanish) => {
      expect(interfaceText("en", english)).toBe(english);
      expect(interfaceText("es", english)).toBe(spanish);
    },
  );

  it.each(actions)("localizes both outcomes for %s", (action, translated) => {
    for (const [outcome, expected] of [
      ["completed", "completado"],
      ["failed", "no se pudo completar"],
    ]) {
      const message = `${action} ${outcome}.`;
      expect(interfaceText("en", message)).toBe(message);
      expect(interfaceText("es", message)).toBe(`${translated}: ${expected}.`);
    }
  });

  it.each(["BRD", "PRD"])(
    "localizes project creation and approval recovery for %s",
    (artifact) => {
      const messages: Array<readonly [string, string]> = [
        [
          `${artifact} project created. Add source evidence to continue.`,
          `Proyecto ${artifact} creado. Añade evidencia de las fuentes para continuar.`,
        ],
        [
          `${artifact} project created with the Alta Digital PyME source pack. Add your own source or continue.`,
          `Proyecto ${artifact} creado con el conjunto de fuentes de Alta Digital PyME. Añade una fuente propia o continúa.`,
        ],
        [
          `The ${artifact} project could not be created.`,
          `No se pudo crear el proyecto ${artifact}.`,
        ],
        [
          `The ${artifact} project could not be created. Your form entries are still here; retry once.`,
          `No se pudo crear el proyecto ${artifact}. Los datos del formulario se conservan; vuelve a intentarlo una vez.`,
        ],
        [
          `Generate the ${artifact} before approval. Your source analysis and answers are saved.`,
          `Genera el ${artifact} antes de aprobarlo. El análisis de fuentes y las respuestas están guardados.`,
        ],
        [
          `The latest ${artifact} version could not be loaded.`,
          `No se pudo cargar la última versión del ${artifact}.`,
        ],
        [
          `AI fixes applied. Review the updated ${artifact}.`,
          `Correcciones aplicadas. Revisa el ${artifact} actualizado.`,
        ],
      ];
      for (const [english, spanish] of messages) {
        expect(interfaceText("en", english)).toBe(english);
        expect(interfaceText("es", english)).toBe(spanish);
      }
    },
  );

  it.each([
    ["Request validation failed.", "La solicitud no supera la validación."],
    [
      "The operation could not be completed.",
      "No se pudo completar la operación.",
    ],
    [
      "Another operation is already running for this project. Wait for it to finish before retrying.",
      "Ya hay una operación en curso para este proyecto. Espera a que termine antes de volver a intentarlo.",
    ],
    [
      "Approved documents are immutable. Start a new version before changing intake decisions.",
      "Los documentos aprobados no se pueden modificar. Inicia una nueva versión antes de cambiar las decisiones de descubrimiento.",
    ],
    [
      "Start a new BRD version to change the language of a saved document.",
      "Inicia una nueva versión del BRD para cambiar el idioma de un documento guardado.",
    ],
    [
      "Wait for the active operation to finish before changing the BRD language.",
      "Espera a que termine la operación en curso antes de cambiar el idioma del BRD.",
    ],
    [
      "The authored document language does not match the requested output language.",
      "El idioma del documento redactado no coincide con el idioma solicitado.",
    ],
    [
      "A targeted revision cannot change the document language.",
      "Una revisión específica no puede cambiar el idioma del documento.",
    ],
    [
      "The model response passed schema validation but could not be applied safely.",
      "La respuesta del modelo supera la validación del esquema, pero no se pudo aplicar de forma segura.",
    ],
    [
      "The live-model revision proposal failed the safe application checks. The PRD is unchanged and the selected findings were routed to human review.",
      "La propuesta de revisión del modelo no superó los controles de aplicación segura. El PRD se conserva sin cambios y los hallazgos seleccionados se remitieron a revisión humana.",
    ],
    [
      "The intake evidence changed. Refresh and review this blocker before recording a resolution.",
      "La evidencia de descubrimiento ha cambiado. Actualiza y revisa este bloqueo antes de registrar una resolución.",
    ],
    [
      "Blocker evidence must quote an exact passage from a currently included source.",
      "La evidencia del bloqueo debe citar un pasaje exacto de una fuente incluida actualmente.",
    ],
    [
      "The suggested answer did not include valid source evidence. Write a human answer or request another suggestion.",
      "La respuesta propuesta no incluye evidencia válida de las fuentes. Escribe una respuesta humana o solicita otra propuesta.",
    ],
    [
      "The batch did not contain one valid, evidence-grounded suggestion per question. No answers were recorded.",
      "El conjunto no contiene una propuesta válida y respaldada por evidencia para cada pregunta. No se ha registrado ninguna respuesta.",
    ],
    [
      "The source did not contain extractable text.",
      "La fuente no contiene texto que se pueda extraer.",
    ],
    [
      "File exceeds the 10485760 byte limit.",
      "El archivo supera el límite de 10485760 bytes.",
    ],
    [
      "Unsupported file extension: .exe.",
      "Extensión de archivo no admitida: .exe.",
    ],
    [
      "Unsupported file extension: none.",
      "Extensión de archivo no admitida: sin extensión.",
    ],
    [
      "MIME type application/pdf does not match .docx.",
      "El tipo MIME application/pdf no corresponde a .docx.",
    ],
    [
      "The selected workflow context exceeds the live-model input limit of 200,000 characters. Review the complete source, intake and document scope before retrying.",
      "El contexto seleccionado supera el límite de entrada de 200,000 caracteres del modelo. Revisa el alcance completo de las fuentes, el descubrimiento y el documento antes de volver a intentarlo.",
    ],
  ])("localizes an authored API boundary message %s", (english, spanish) => {
    expect(interfaceText("en", english)).toBe(english);
    expect(interfaceText("es", english)).toBe(spanish);
  });

  it("leaves unrecognized errors and similar source or model text literal", () => {
    for (const text of [
      "Provider returned: BRD project created. Add source evidence to continue.",
      "BRD project created. Add source evidence to continue. SOURCE-042 says scope is pending.",
      "The Acme project could not be created. Your form entries are still here; retry once.",
      "The latest BRD version could not be loaded. Quoted by María López.",
      "Run Customer Model failed.",
      "Unsupported file extension: .custom/source.",
      "SOURCE-042 / v1.7 / María López / Customer policy says approval is required.",
      "User-entered answer: Another operation is already running for this project.",
      "Source note: The next BRD will be generated in the selected language.",
      "The authored document language does not match the requested output language. Source DOC-042 reports Spanish.",
      "Set Document Language failed. SOURCE-042 preserves the original decision.",
      "Set Document Language Preference failed.",
    ]) {
      expect(interfaceText("es", text)).toBe(text);
      expect(interfaceText("en", text)).toBe(text);
    }
  });

  it("preserves authored message whitespace without mutating its input", () => {
    const text = "  BRD project created. Add source evidence to continue.\n";
    expect(interfaceText("es", text)).toBe(
      "  Proyecto BRD creado. Añade evidencia de las fuentes para continuar.\n",
    );
    expect(text).toBe(
      "  BRD project created. Add source evidence to continue.\n",
    );
  });
});
