// Exact offline translations of the frozen synthetic fixture. Unknown text is never guessed.
const pairs: readonly (readonly [string, string])[] = [
  [
    "The pilot sources leave the reusable-document expiry trigger and temporary-copy deletion boundary for accountable-owner confirmation.",
    "Las fuentes del piloto dejan a la confirmación del responsable el inicio del vencimiento de los documentos reutilizables y el límite para eliminar las copias temporales.",
  ],
  [
    "Confirm the documented pilot lifecycle position and retain it in the decision log for final owner sign-off.",
    "Confirma la decisión documentada sobre el ciclo de vida del piloto y consérvala en el registro de decisiones para la aprobación final del responsable.",
  ],
  [
    "The BRD needs the pilot response-time and availability measures tied to the Dossier API.",
    "El BRD necesita las medidas de tiempo de respuesta y disponibilidad del piloto vinculadas a Dossier API.",
  ],
  [
    "Have the architecture and product owners provide measurable targets.",
    "Pide a los responsables de arquitectura y producto objetivos medibles.",
  ],
  [
    "The dossier is available does not specify the resume channel, reused state, or observable outcome.",
    "La frase sobre la disponibilidad del expediente no especifica el canal para retomarlo, el estado reutilizado ni el resultado observable.",
  ],
  [
    "Add mobile and Web PyME preconditions, the returned dossier state, and the duplicate-upload outcome.",
    "Agrega las precondiciones de los canales móvil y Web PyME, el estado devuelto del expediente y el resultado ante una carga duplicada.",
  ],
  [
    "No included source requires an applicant reminder before reusable-document expiry.",
    "Ninguna fuente incluida exige un recordatorio a la persona solicitante antes del vencimiento de los documentos reutilizables.",
  ],
  [
    "Confirm or reject the proposal during human review.",
    "Confirma o rechaza la propuesta durante la revisión humana.",
  ],
  [
    "When does the 30-day reusable-document window begin for the Alta Digital PyME pilot?",
    "¿Cuándo comienza el periodo de 30 días para reutilizar documentos en el piloto de Alta Digital PyME?",
  ],
  [
    "The source pack defines the reuse period but leaves its trigger for an accountable human decision.",
    "El conjunto de fuentes define el periodo de reutilización, pero deja su inicio a la decisión de una persona responsable.",
  ],
  [
    "Which sourced response-time, availability, and load targets govern the Dossier API pilot?",
    "¿Qué objetivos documentados de tiempo de respuesta, disponibilidad y carga rigen el piloto de Dossier API?",
  ],
  [
    "The architecture and controls source contains measurable pilot service targets that should be carried into the BRD.",
    "La fuente de arquitectura y controles contiene objetivos medibles del servicio piloto que deben incorporarse al BRD.",
  ],
  [
    "Is branch-assisted handoff included in the pilot alongside mobile and Web PyME?",
    "¿El piloto incluye la transferencia asistida en sucursal junto con los canales móvil y Web PyME?",
  ],
  [
    "Mobile and Web PyME are confirmed, while branch-assisted handoff is disputed across the sources.",
    "Los canales móvil y Web PyME están confirmados; las fuentes discrepan sobre la transferencia asistida en sucursal.",
  ],
  [
    "One dossier_id is reused across the supported Alta Digital PyME channels.",
    "Se reutiliza un único dossier_id en los canales compatibles de Alta Digital PyME.",
  ],
  [
    "Document state changes retain checksum, channel, actor, timestamp, and correlation evidence.",
    "Los cambios de estado del documento conservan suma de verificación, canal, actor, fecha y hora, y evidencia de correlación.",
  ],
  [
    "Verified eligible documents are reused before requesting another upload.",
    "Los documentos elegibles verificados se reutilizan antes de solicitar otra carga.",
  ],
  [
    "Identity Hub MX and the Dossier API are the two named pilot integrations.",
    "Identity Hub MX y Dossier API son las dos integraciones identificadas del piloto.",
  ],
  [
    "The exact trigger for the 30-day reusable-document window needs owner confirmation.",
    "La persona responsable debe confirmar el inicio exacto del periodo de 30 días para reutilizar documentos.",
  ],
  [
    "The product brief leaves the reuse-window trigger open while the controls memo fixes post-decision deletion timing.",
    "El resumen del producto deja abierto el inicio del periodo de reutilización, mientras que la nota de controles fija el plazo de eliminación posterior a la decisión.",
  ],
  [
    "Branch-assisted handoff is desirable in one source and excluded from the pilot in another.",
    "Una fuente considera deseable la transferencia asistida en sucursal y otra la excluye del piloto.",
  ],
  [
    "Applicant expiry reminders are proposed but not source-backed.",
    "Se proponen recordatorios de vencimiento para la persona solicitante, pero no están sustentados en fuentes.",
  ],
  [
    "Success targets are not baselined.",
    "Los objetivos de éxito no tienen una línea base.",
  ],
  [
    "Notification behavior needs product confirmation.",
    "El área de producto debe confirmar el comportamiento de las notificaciones.",
  ],
  [
    "Approved data-retention policy",
    "Política aprobada de conservación de datos",
  ],
  [
    "Performance service-level objectives",
    "Objetivos del nivel de servicio de rendimiento",
  ],
];
export function demoAgentTranslation(
  text: string,
  target: "en" | "es",
): string | null {
  const pair = pairs.find(([en, es]) => en === text || es === text);
  return pair ? pair[target === "es" ? 1 : 0] : null;
}
