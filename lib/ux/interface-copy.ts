import { BBVA_ROLES, roleLabel } from "@/lib/bbva-roles";
import type { UiLanguage } from "@/lib/ux/language";

/** Only explicitly authored interface strings are translated; evidence is never translated. */
const spanish: Record<string, string> = {
  "The model proposal request failed; no human decision was recorded.":
    "La solicitud de propuesta del modelo falló; no se registró ninguna decisión humana.",
  "Retry requires a new request identifier; the failed request does not repeat the model call.":
    "Para volver a intentarlo se necesita una solicitud nueva; la solicitud fallida no repite la llamada al modelo.",
  "The previous model attempt failed. Start a new request to retry.":
    "El intento anterior del modelo falló. Inicia una solicitud nueva para volver a intentarlo.",
  "Invalid local author declaration.":
    "La identidad local declarada no es válida.",
  "This request identifier was already used for a different change.":
    "Esta solicitud ya se utilizó para un cambio distinto. Vuelve a cargar antes de intentarlo.",
  "This proposal request has already completed. Consult its recorded decision before requesting another proposal.":
    "Esta propuesta ya se preparó. Consulta el registro antes de solicitar otra.",
  "The accepted proposal must belong to the reviewed item.":
    "La propuesta aceptada debe corresponder al elemento revisado.",
  "The accepted proposal must belong to the reviewed questions.":
    "La propuesta aceptada debe corresponder a las preguntas revisadas.",
  "This project changed while the decision was being recorded. Reload it before retrying.":
    "El proyecto cambió mientras se registraba la decisión. Vuelve a cargar antes de intentarlo.",
  "Recorded audit history is immutable.":
    "El historial registrado no se puede modificar.",
  "Configured reviewer": "Responsable de revisión configurado",
  "Recorded author": "Autor registrado",
  "Requested a workflow operation.": "Se solicitó una operación del flujo.",
  "Deferred a clarification with a recorded explanation.":
    "Se aplazó una aclaración con un motivo registrado.",
  "Recorded a clarification response.":
    "Se registró una respuesta de aclaración.",
  "Recorded a source-conflict resolution.":
    "Se registró la resolución de un conflicto de fuentes.",
  "Recorded a human decision on quality findings.":
    "Se registró una decisión humana sobre hallazgos de calidad.",
  "Authorized drafting with unresolved decisions retained.":
    "Se autorizó la redacción sin resolver las decisiones pendientes.",
  "Edited the canonical draft.": "Se editó el borrador canónico.",
  "Started a new review cycle while retaining prior decisions.":
    "Se inició un nuevo ciclo de revisión conservando las decisiones anteriores.",
  "Changed the language for the next document.":
    "Se cambió el idioma del próximo documento.",
  "Explicitly approved the exact document version.":
    "Se aprobó explícitamente la versión exacta del documento.",
  "Recorded a participant contribution or its status.":
    "Se registró una aportación de participante o su estado.",
  "Recorded feedback on a draft version.":
    "Se registró un comentario sobre una versión del borrador.",
  "Requested source and readiness analysis.":
    "Se solicitó el análisis de fuentes y preparación.",
  "Requested generation of the canonical draft.":
    "Se solicitó la generación del borrador canónico.",
  "Requested review of the current document.":
    "Se solicitó la revisión del documento actual.",
  "Requested supported corrections to the draft.":
    "Se solicitaron correcciones respaldadas del borrador.",
  "Export completed.": "Preparación de archivos completada.",
  "Export failed.": "No se pudieron preparar los archivos.",
  "Exported the approved document.": "Se exportó el documento aprobado.",
  "Explicitly accepted an AI-assisted proposal as a human response.":
    "Se aceptó explícitamente una propuesta de IA como respuesta humana.",
  "Added source material to the current intake.":
    "Se agregaron fuentes al contexto actual.",
  "Prepared an AI proposal for a clarification; no human decision recorded.":
    "Se preparó una propuesta de IA para una aclaración; no se registró una decisión humana.",
  "Explicitly confirmed a batch of reviewed clarification responses.":
    "Se confirmó explícitamente un lote de respuestas de aclaración revisadas.",
  "Prepared AI proposals for pending clarifications; no human decisions recorded.":
    "Se prepararon propuestas de IA para las aclaraciones pendientes; no se registraron decisiones humanas.",
  "Each proposal requires explicit human review and acceptance.":
    "Cada propuesta requiere revisión y aceptación humana explícitas.",
  "The proposal requires explicit human review and acceptance.":
    "La propuesta requiere revisión y aceptación humana explícitas.",
  "The individual responses and disposition reasons are retained in the linked canonical snapshot.":
    "Las respuestas individuales y sus motivos se conservan en la copia canónica vinculada.",
  "Source inclusion requested; source authority and content remain subject to review.":
    "Se solicitó incluir la fuente; su autoridad y contenido siguen sujetos a revisión.",
  "No additional rationale recorded.": "No se registró un motivo adicional.",
  "SDLC process": "Proceso SDLC",
  "Current workflow": "Flujo actual",
  "The current questions or sources do not match the curated demo example. Review them individually or reset the demonstration.":
    "Las preguntas o fuentes actuales no coinciden con el ejemplo de demo. Revísalas por separado o restablece la demostración.",
  "Next step: Run quality review":
    "Siguiente paso: Ejecutar revisión de calidad",
  "Demo example reset. Sources are ready to analyze; there is no draft or approval.":
    "Ejemplo de demo restablecido. Las fuentes están listas para analizar; no hay borrador ni aprobación.",
  "Quality review complete. Review any remaining human decisions; no approval was recorded.":
    "Revisión de calidad completada. Revisa las decisiones humanas pendientes; no se registró ninguna aprobación.",
  "Live AI is selected, but the server has no API key. Set OPENAI_API_KEY on the server, or restart with DEMO_MODE=true for offline examples. AI actions are unavailable until then.":
    "Está seleccionado el modo de IA real, pero el servidor no tiene clave de API. Configura OPENAI_API_KEY en el servidor o reinícialo con DEMO_MODE=true para usar ejemplos sin conexión. Las acciones de IA no están disponibles hasta entonces.",
  "Reviewing and applying safe corrections… Human decisions remain pending.":
    "Revisando y aplicando correcciones seguras… Las decisiones humanas siguen pendientes.",
  "Loading the latest version for approval…":
    "Cargando la última versión para aprobación…",
  "Reset demonstration": "Restablecer demostración",
  "An operation is in progress. Please wait.":
    "Hay una operación en curso. Espera a que termine.",
  "Complete the preceding requirements to enable this action.":
    "Completa los requisitos previos para habilitar esta acción.",
  "These questions are closed for this document version. Start a new version to change discovery answers.":
    "Las preguntas están cerradas para esta versión del documento. Inicia una nueva versión para cambiar las respuestas de descubrimiento.",
  "An operation is in progress. Please wait before answering.":
    "Hay una operación en curso. Espera a que termine antes de responder.",
  "Questions are closed for this version. Start a new version to answer.":
    "Las preguntas están cerradas para esta versión. Inicia una nueva versión para responder.",
  "Review and apply safe corrections": "Revisar y aplicar correcciones seguras",
  "Demo example. Review this proposed resolution, then Send answer to record your decision.":
    "Ejemplo de demo. Revisa la resolución propuesta y pulsa Enviar respuesta para registrar tu decisión.",
  "Review the response and choose how to record it before sending.":
    "Revisa la respuesta y elige cómo registrarla antes de enviarla.",
  "Demo shortcuts require DEMO_MODE=true on the server.":
    "Los atajos de demo requieren DEMO_MODE=true en el servidor.",
  "Demo example shortcuts require DEMO_MODE=true on the server.":
    "Los atajos de ejemplo requieren DEMO_MODE=true en el servidor.",
  "Demo example": "Ejemplo de demo",
  "Model access is managed on the server. These values are read-only for every role.":
    "El acceso a modelos se administra en el servidor. Estos valores son de solo lectura para todos los roles.",
  "Prepared example": "Ejemplo preparado",
  "This prepared example always uses fixed results without model calls, even when the server runs in live mode. Use Configure a new project below to work with live AI when it is enabled on the server.":
    "Este ejemplo preparado siempre usa resultados fijos sin llamadas al modelo, aunque el servidor opere con IA real. Pulsa Configurar un proyecto nuevo abajo para usar IA real cuando esté habilitada en el servidor.",
  "Current execution mode": "Modo de ejecución actual",
  "Not active for this project": "Inactivo en este proyecto",
  "Model connection details": "Detalles de conexión al modelo",
  "Server-managed model provider": "Proveedor administrado en el servidor",
  "Last recorded live model": "Último modelo real registrado",
  "No live model run recorded": "Aún no hay ejecuciones con un modelo real",
  "Project and interface options": "Opciones del proyecto y de la interfaz",
  "Configure a new project in Project setup. For an existing draft, start a new version to change scope, sources or document language. Use the header for interface language and role.":
    "Configura un proyecto nuevo en Configuración del proyecto. Si ya tienes un borrador, inicia una nueva versión para cambiar alcance, fuentes o idioma del documento. Usa la cabecera para el idioma de la interfaz y tu rol.",
  "Configure a new project": "Configurar un proyecto nuevo",
  "Roles and permissions": "Roles y permisos",
  "Review configuration": "Consulta la configuración",

  "Coordinate participants and dependencies":
    "Coordina participantes y dependencias",
  "Contribute specialist evidence": "Aporta evidencia especializada",
  "This role cannot approve requirements. Select App Owner or Product Owner.":
    "Este rol no puede aprobar requerimientos. Selecciona App Owner o Product Owner.",
  "This role cannot override a review blocker. Select an accountable review role.":
    "Este rol no puede resolver un bloqueo de revisión. Selecciona un rol responsable de la revisión.",
  "Presentation mode": "Modo presentación",
  "Full workspace": "Espacio completo",
  "Ideation & definition": "Ideación y definición",
  "Requirements generation & review": "Generación y revisión de requerimientos",
  "Document language": "Idioma del documento",
  "Document language is independent of the interface. Saved versions keep their original content.":
    "El idioma del documento es independiente de la interfaz. Las versiones guardadas conservan su contenido original.",
  "Exports use the language of the saved document, even when the next version preference differs.":
    "Las exportaciones usan el idioma del documento guardado, aunque la preferencia para la próxima versión sea diferente.",
  "Change language in a new version": "Cambiar idioma en una nueva versión",
  "Ready to draft does not mean approved":
    "Preparado para redactar no significa aprobado",
  "Resolve the definition questions before drafting. Drafting permission does not clear approval or export blockers.":
    "Resuelve las preguntas de definición antes de redactar. La autorización para redactar no elimina los bloqueos de aprobación o exportación.",
  "Analysis Document": "Documento de Análisis",
  "The analysis document could not be downloaded.":
    "No se pudo descargar el documento de análisis.",
  "Preparing analysis document download…":
    "Preparando la descarga del documento de análisis…",
  "Enhanced functional analysis with requirements, decisions, open questions, evidence and approval record":
    "Análisis funcional enriquecido con requerimientos, decisiones, preguntas pendientes, evidencia y registro de aprobación",
  ANALYSIS: "ANÁLISIS",
  "Start a new PRD version": "Iniciar una nueva versión del PRD",
  "The example BRD could not be opened.": "No se pudo abrir el BRD de ejemplo.",
  Download: "Descargar",
  "The operation could not be completed. Review the original details below.":
    "No se pudo completar la operación. Revisa los detalles originales a continuación.",
  "Original diagnostic details": "Detalles originales del diagnóstico",
  "Discard unsaved edits and open another requirement?":
    "¿Descartar los cambios sin guardar y abrir otro requisito?",
  "Reset the demo workspace to its seeded state?":
    "¿Restablecer el espacio de demostración a su estado inicial?",
  "Configured OpenAI model": "Modelo de OpenAI configurado",
  "Deterministic fixture model": "Modelo de demostración determinista",
  "Data requirements": "Requisitos de datos",
  "Missing NFR": "Requisito no funcional pendiente",
  "Business service and non-functional requirements":
    "Requisitos del servicio de negocio y no funcionales",
  "Acceptance-criteria quality": "Calidad de los criterios de aceptación",
  "Business and functional requirements": "Requisitos de negocio y funcionales",
  "Unsupported inference": "Inferencia sin respaldo",
  "Jira readiness": "Preparación para Jira",
  "Requirements workspace": "Espacio de requisitos",
  "Review source material, resolve decisions and prepare the BRD.":
    "Revisa las fuentes, resuelve las decisiones y prepara el BRD.",
  Setup: "Preparación",
  "Agent questions": "Preguntas del agente",
  "Human answers": "Respuestas humanas",
  "BRD & review": "BRD y revisión",
  "Epics & stories": "Épicas e historias",
  "Deferred source conflicts still need an accountable decision before drafting. Revisit a question, review AI drafts, or record a specific blocker resolution.":
    "Las contradicciones aplazadas necesitan una decisión responsable antes de redactar. Revisa una pregunta o las propuestas del agente, o registra la resolución específica del bloqueo.",
  "Review deferred question": "Revisar pregunta aplazada",
  "Deferred decisions need review":
    "Decisiones aplazadas pendientes de revisión",

  Administrator: "Administrador",
  "Epics and stories": "Épicas e historias",
  "Retrieves approved source passages and identifies facts, gaps, conflicts, and assumptions.":
    "Recupera pasajes de las fuentes e identifica hechos, vacíos, contradicciones y supuestos.",
  "Routes focused questions to the accountable business, architecture, or control role and saves the answers used in the BRD.":
    "Dirige las preguntas al responsable de negocio, arquitectura o controles y guarda las respuestas utilizadas en el BRD.",
  "Applies the selected BRD template and generates the sectioned document.":
    "Aplica la plantilla del BRD y genera el documento organizado en secciones.",
  "Checks the Domain Quality Guide, required sections, code-versus-document consistency, privacy, security, controls, and testability.":
    "Revisa la Guía de Calidad, las secciones obligatorias, la coherencia entre código y documentos, la privacidad, la seguridad, los controles y la verificabilidad.",
  "Verifies requirement-to-source links and fixes findings that do not need a human decision.":
    "Comprueba los vínculos entre requisitos y fuentes y corrige los hallazgos que no requieren una decisión humana.",
  "Routes each step, records run state, and keeps final human sign-off mandatory.":
    "Coordina los pasos, registra el estado y mantiene la aprobación humana final como obligatoria.",
  "Epic & story decomposition agent": "Agente de épicas e historias",
  "Creates linked epics and user stories from the approved BRD without publishing them.":
    "Crea épicas e historias vinculadas al BRD aprobado sin publicarlas.",
  "BRD in Markdown": "BRD en Markdown",
  "Portable, readable source document": "Documento legible y portable",
  "BRD in DOCX": "BRD en DOCX",
  "Review-ready document with source appendix":
    "Documento para revisión con anexo de fuentes",
  "Print-friendly BRD": "BRD para impresión",
  "Accessible HTML for browser or PDF print":
    "HTML accesible para navegador o impresión en PDF",
  "Structured BRD JSON": "JSON estructurado del BRD",
  "Structured BRD data file": "Archivo de datos estructurados del BRD",
  DATA: "DATOS",
  "Requirement-to-source mapping": "Relación de requisitos con sus fuentes",
  "Technical requirements annex": "Anexo de requisitos técnicos",
  "BRD-derived systems, integrations, controls, acceptance criteria, and exact source links":
    "Sistemas, integraciones, controles, criterios de aceptación y citas exactas derivados del BRD",
  TECHNICAL: "TÉCNICO",
  "Jira import CSV": "CSV de importación para Jira",
  "Jira import ordered by epic and story":
    "Importación de Jira ordenada por épica e historia",
  "Jira API payload": "Datos para la API de Jira",
  "ADF-formatted issue payload preview":
    "Vista previa de los datos de elementos en formato ADF",
  "Quality report data": "Datos del informe de calidad",
  "Metrics, calculations, and findings": "Métricas, cálculos y hallazgos",
  ASSURANCE: "GARANTÍA",
  "Readable quality report": "Informe de calidad legible",
  "Human-readable review package": "Paquete de revisión legible",
  "Audit history": "Historial de auditoría",
  "Workflow events and correlation IDs":
    "Eventos del flujo e identificadores de referencia",
  "Run metrics": "Métricas de ejecución",
  "Token, cost, latency, and outcome data":
    "Datos de tokens, coste, latencia y resultados",
  "The project does not match the canonical contract.":
    "El proyecto no cumple el contrato canónico.",
  "Unresolved Critical intake decisions block final exports; permission to draft is not final approval.":
    "Las decisiones críticas pendientes bloquean las exportaciones finales; la autorización para redactar no es una aprobación final.",
  "The current draft still requires human reconciliation of its recorded intake decisions.":
    "Es necesario conciliar el borrador con las decisiones de descubrimiento registradas.",
  "Approve the current document version before downloading exports.":
    "Aprueba la versión actual del documento antes de descargar las exportaciones.",
  "A matching human approval is required for the current document.":
    "El documento actual necesita una aprobación humana que corresponda a esta versión.",
  "The document approval is missing from the project's recorded decisions.":
    "La aprobación del documento no consta en las decisiones registradas.",
  "The current document differs from its approved version snapshot. Review and approve the changed version first.":
    "El documento actual difiere de la versión aprobada. Revisa y aprueba primero la versión modificada.",
  "The current document must have a passing quality review with no open Critical findings.":
    "El documento debe superar la revisión de calidad y no tener hallazgos críticos abiertos.",
  "The current document matches its recorded human approval and quality review.":
    "El documento actual corresponde a su aprobación humana y revisión de calidad registradas.",
  "Open Critical findings must be resolved or explicitly overridden by a human.":
    "Una persona debe resolver o autorizar explícitamente los hallazgos críticos abiertos.",
  "Apply the available AI remediation before approving this BRD version.":
    "Aplica las correcciones disponibles del agente antes de aprobar esta versión del BRD.",
  "Every accepted BRD requirement must link to an identified source passage.":
    "Cada requisito aceptado del BRD debe vincularse con un pasaje identificado de una fuente.",
  "A named App Owner or Product Owner is required for BRD sign-off.":
    "La aprobación del BRD requiere App Owner o Product Owner designado.",
  "Run the Domain Quality Guide before signing off the BRD.":
    "Ejecuta la Guía de Calidad antes de aprobar el BRD.",
  "Problem challenge": "Revisión del problema",
  "Review another pending question": "Revisar otra pregunta pendiente",
  "Review the AI draft and record your own decision evidence. A suggestion never resolves a blocker or confirms a decision.":
    "Revisa el borrador de IA y registra la evidencia de tu propia decisión. Una propuesta nunca resuelve un bloqueo ni confirma una decisión.",
  "Reviewed discovery decisions recorded. Remaining blockers still require their own resolution.":
    "Decisiones revisadas registradas. Los bloqueos restantes necesitan su propia resolución.",
  "Product brief": "Resumen del producto",
  "Systems & controls": "Sistemas y controles",
  "Pilot operations plan": "Plan operativo del piloto",
  "Reference BRD": "BRD de referencia",
  "Domain glossary": "Glosario del dominio",
  "Control references": "Referencias de control",
  "Current-state Python service": "Servicio Python actual",
  "Scope, personas, journeys, outcomes, data, and decisions":
    "Alcance, perfiles, recorridos, resultados, datos y decisiones",
  "Systems touched, service targets, controls, and recovery":
    "Sistemas afectados, objetivos de servicio, controles y recuperación",
  "Scenarios, operating model, go-live, and rollback":
    "Escenarios, modelo operativo, lanzamiento y reversión",
  "Approved structure, requirement pattern, and acceptance style":
    "Estructura aprobada, patrón de requisitos y criterios de aceptación",
  "Pilot score threshold and mandatory review checks":
    "Umbral de calidad del piloto y controles obligatorios",
  "Bank-specific terms, identifiers, and approved definitions":
    "Términos bancarios, identificadores y definiciones aprobadas",
  "Non-negotiable access, audit, data, and approval controls":
    "Controles obligatorios de acceso, auditoría, datos y aprobación",
  "Dossier interface, validation, telemetry, and a document-policy mismatch":
    "Interfaz del expediente, validación, telemetría y una discrepancia de política documental",
  "Source review and questions": "Revisión de fuentes y preguntas",
  "BRD drafting": "Redacción del BRD",
  "Requirements check": "Revisión de requisitos",
  "Suggested fixes": "Correcciones propuestas",
  readiness: "descubrimiento",
  authoring: "redacción",
  review: "revisión",
  revision: "corrección",
  "Not recorded": "Sin registrar",
  "Source document": "Documento de origen",
  "The intake changed. Request fresh suggestions and review them before recording decisions.":
    "El descubrimiento ha cambiado. Solicita propuestas actualizadas y revísalas antes de registrar las decisiones.",
  "Record critical blocker decisions using their specific resolution and evidence controls.":
    "Registra las decisiones sobre bloqueos críticos con sus controles de resolución y evidencia.",
  "A selected question is no longer open or deferred. Refresh the intake.":
    "Una pregunta seleccionada ya no está abierta ni aplazada. Actualiza el descubrimiento.",
  "Review intake answers before drafting, after the active analysis has finished.":
    "Revisa las respuestas antes de redactar y después de finalizar el análisis activo.",
  "The clarification question was not found.":
    "No se encontró la pregunta de aclaración.",
  "That question already has a human answer.":
    "Esa pregunta ya tiene una respuesta humana.",
  Functional: "Funcional",
  "Non-functional": "No funcional",
  Data: "Datos",
  Integration: "Integración",
  Security: "Seguridad",
  Privacy: "Privacidad",
  "Regulatory or control": "Normativa o control",
  Operational: "Operativo",
  Observability: "Observabilidad",
  Accessibility: "Accesibilidad",
  "Business input": "Información de negocio",
  Policy: "Política",
  "Regulatory guidance": "Orientación normativa",
  "Architecture standard": "Estándar de arquitectura",
  "Source code": "Código fuente",
  "Security standard": "Estándar de seguridad",
  "Data standard": "Estándar de datos",
  "Historical example": "Ejemplo histórico",
  "Existing Jira item": "Elemento existente de Jira",
  "Workshop note": "Nota de taller",
  Other: "Otro",
  "Historical example only": "Solo ejemplo histórico",
  Unverified: "Sin verificar",
  "Source gap": "Vacío de evidencia",
  Scope: "Alcance",
  "Success measure": "Medida de éxito",
  Contradiction: "Contradicción",
  "Continue with assumption": "Continuar con supuesto",
  "No response recorded": "Sin respuesta registrada",
  Added: "Añadido",
  Removed: "Eliminado",
  Changed: "Modificado",
  Unchanged: "Sin cambios",
  "No previous section content.": "Sin contenido de sección anterior.",
  "No section content in this version.":
    "Sin contenido de sección en esta versión.",
  "Review the deferred decisions before drafting":
    "Revisa las decisiones aplazadas antes de redactar",
  "Not applicable to the scope of this BRD.":
    "No aplica al alcance de este BRD.",
  "Use voice input": "Usar entrada de voz",
  "Speech language": "Idioma del dictado",
  Español: "Español",
  "Listening…": "Escuchando…",
  "Review voice transcript": "Revisar transcripción",
  "Use reviewed transcript": "Usar transcripción revisada",
  "Discard transcript": "Descartar transcripción",
  "Stop recording": "Detener grabación",
  "Start recording": "Iniciar grabación",
  "Voice input is unavailable in this browser. Type your response in the text field.":
    "La entrada de voz no está disponible en este navegador. Escribe la respuesta en el campo de texto.",
  "Your browser requests microphone access and uses its speech service to transcribe. Review the transcript before using it.":
    "El navegador solicita acceso al micrófono y usa su servicio de voz para transcribir. Revisa el texto antes de usarlo.",
  "Microphone access was declined. You can type your response below.":
    "No se permitió el acceso al micrófono. Puedes escribir la respuesta.",
  "Speech could not be captured. Try again or type your response.":
    "No se pudo capturar la voz. Inténtalo de nuevo o escribe la respuesta.",
  "Voice input could not start. You can continue by typing.":
    "No se pudo iniciar el dictado. Puedes continuar escribiendo.",
  "The project could not be loaded.": "No se pudo cargar el proyecto.",
  "The demo source pack is unavailable.":
    "El conjunto de fuentes de demostración no está disponible.",
  "No safe automated edit is available. Review the open findings and record a human decision.":
    "No hay una corrección automática segura disponible. Revisa los hallazgos abiertos y registra una decisión humana.",
  "The operation could not be completed.": "No se pudo completar la operación.",
  "Request failed.": "No se pudo completar la solicitud.",
  "Request validation failed.": "La solicitud no supera la validación.",
  "Cross-site mutation requests are blocked.":
    "Las solicitudes de modificación desde otros sitios están bloqueadas.",
  "Cross-origin mutation requests are blocked.":
    "Las solicitudes de modificación desde otros orígenes están bloqueadas.",
  "This endpoint requires JSON.":
    "Esta operación requiere datos en formato JSON.",
  "Generate a document before running its quality review.":
    "Genera un documento antes de ejecutar su revisión de calidad.",
  "Approved documents are locked. Start a new version before requesting another quality review.":
    "Los documentos aprobados están bloqueados. Inicia una nueva versión antes de solicitar otra revisión de calidad.",
  "Wait for the active operation to finish before requesting a quality review of an unapproved draft.":
    "Espera a que termine la operación en curso antes de solicitar la revisión de calidad del borrador pendiente de aprobación.",
  "Choose an existing chunk from an included source.":
    "Elige un pasaje existente de una fuente incluida.",
  "That source is already linked to the requirement.":
    "Esa fuente ya está vinculada al requisito.",
  "A non-empty requirement statement is required.":
    "El enunciado del requisito no puede estar vacío.",
  "A blocker override requires a rationale.":
    "Debes justificar la autorización para continuar con un bloqueo.",
  "Only a blocked workflow can be overridden.":
    "Solo se puede autorizar la continuación de un flujo bloqueado.",
  "A review finding can be overridden only during revision or human review.":
    "Solo se puede autorizar un hallazgo durante la corrección o la revisión humana.",
  "Choose one or more existing review findings to override.":
    "Elige uno o más hallazgos existentes para registrar la autorización.",
  "Only open findings assigned to human judgment can be confirmed here.":
    "Aquí solo se pueden confirmar hallazgos abiertos que requieren una decisión humana.",
  "Another operation is already running for this project. Wait for it to finish before retrying.":
    "Ya hay una operación en curso para este proyecto. Espera a que termine antes de volver a intentarlo.",
  "Generate the current draft before starting another document version.":
    "Genera el borrador actual antes de iniciar otra versión del documento.",
  "Wait for the active model operation to finish before starting a new version.":
    "Espera a que termine la operación del modelo antes de iniciar una nueva versión.",
  "Start a new BRD version to change the language of a saved document.":
    "Inicia una nueva versión del BRD para cambiar el idioma de un documento guardado.",
  "Wait for the active operation to finish before changing the BRD language.":
    "Espera a que termine la operación en curso antes de cambiar el idioma del BRD.",
  "The next BRD will be generated in the selected language.":
    "El siguiente BRD se generará en el idioma seleccionado.",
  "Save the current document snapshot before starting another version.":
    "Guarda la versión actual del documento antes de iniciar otra versión.",
  "Update stakeholder input before generating the first draft.":
    "Actualiza las aportaciones de los participantes antes de generar el primer borrador.",
  "The selected stakeholder no longer exists. Refresh the checklist.":
    "El participante seleccionado ya no existe. Actualiza la lista de participantes.",
  "Choose an existing draft version before giving feedback.":
    "Elige una versión existente del borrador antes de añadir comentarios.",
  "The selected section does not belong to that version.":
    "La sección seleccionada no pertenece a esa versión.",
  "The active blocker belongs to a different intake run.":
    "El bloqueo activo pertenece a otro análisis de descubrimiento.",
  "Approved documents are immutable. Start a new version before changing intake decisions.":
    "Los documentos aprobados no se pueden modificar. Inicia una nueva versión antes de cambiar las decisiones de descubrimiento.",
  "Wait for the active operation to finish before resolving intake decisions.":
    "Espera a que termine la operación en curso antes de resolver las decisiones de descubrimiento.",
  "Choose an existing open intake blocker and review its current evidence.":
    "Elige un bloqueo de descubrimiento abierto y revisa su evidencia actual.",
  "The intake evidence changed. Refresh and review this blocker before recording a resolution.":
    "La evidencia de descubrimiento ha cambiado. Actualiza y revisa este bloqueo antes de registrar una resolución.",
  "Blocker evidence must quote an exact passage from a currently included source.":
    "La evidencia del bloqueo debe citar un pasaje exacto de una fuente incluida actualmente.",
  "No matching clarification question was found.":
    "No se encontró la pregunta de aclaración correspondiente.",
  "Use the specific blocker resolution to record a post-draft decision and renew document reconciliation and quality review.":
    "Usa la resolución específica del bloqueo para registrar una decisión posterior al borrador y repetir la conciliación del documento y la revisión de calidad.",
  "Resolve or explicitly defer the open intake questions before drafting.":
    "Resuelve o aplaza explícitamente las preguntas abiertas de descubrimiento antes de redactar.",
  "Resolve each Critical intake blocker or explicitly authorize drafting with those blockers still visible.":
    "Resuelve cada bloqueo crítico de descubrimiento o autoriza explícitamente la redacción con esos bloqueos visibles.",
  "The selected evidence exceeds the bounded suggestion catalogue.":
    "La evidencia seleccionada supera el límite del catálogo de propuestas.",
  "The selected suggestion context exceeds the configured model input limit.":
    "El contexto seleccionado para la propuesta supera el límite de entrada configurado para el modelo.",
  "The selected suggestion context exceeds the configured model input limit. Review a smaller group of questions.":
    "El contexto seleccionado para la propuesta supera el límite de entrada del modelo. Revisa un grupo más pequeño de preguntas.",
  "The suggested answer did not match the canonical contract.":
    "La respuesta propuesta no cumple el contrato canónico.",
  "The suggested answer selected unknown, repeated or invalid source evidence.":
    "La respuesta propuesta seleccionó evidencia desconocida, repetida o no válida.",
  "The suggested answer did not include valid source evidence. Write a human answer or request another suggestion.":
    "La respuesta propuesta no incluye evidencia válida de las fuentes. Escribe una respuesta humana o solicita otra propuesta.",
  "Choose only current open or deferred questions.":
    "Elige solo preguntas actuales que estén abiertas o aplazadas.",
  "Each selected question requires exactly one suggestion.":
    "Cada pregunta seleccionada requiere exactamente una propuesta.",
  "A source-backed response must cite verified evidence.":
    "Una respuesta respaldada por fuentes debe citar evidencia verificada.",
  "The batch did not contain one valid, evidence-grounded suggestion per question. No answers were recorded.":
    "El conjunto no contiene una propuesta válida y respaldada por evidencia para cada pregunta. No se ha registrado ninguna respuesta.",
  "The model response did not match the canonical output contract.":
    "La respuesta del modelo no cumple el contrato canónico de salida.",
  "The model response passed schema validation but could not be applied safely.":
    "La respuesta del modelo supera la validación del esquema, pero no se pudo aplicar de forma segura.",
  "The authored document language does not match the requested output language.":
    "El idioma del documento redactado no coincide con el idioma solicitado.",
  "A targeted revision cannot change the document language.":
    "Una revisión específica no puede cambiar el idioma del documento.",
  "The live-model revision proposal failed the safe application checks. The PRD is unchanged and the selected findings were routed to human review.":
    "La propuesta de revisión del modelo no superó los controles de aplicación segura. El PRD se conserva sin cambios y los hallazgos seleccionados se remitieron a revisión humana.",
  "The source did not contain extractable text.":
    "La fuente no contiene texto que se pueda extraer.",
  "At least one source file is required.":
    "Debes añadir al menos un archivo de origen.",
  "Sources can only be changed during intake. Start a new workflow run before changing evidence.":
    "Solo se pueden cambiar las fuentes durante el descubrimiento. Inicia una nueva ejecución del flujo antes de cambiar la evidencia.",
  "CSV parsing failed.": "No se pudo leer el archivo CSV.",
  "Document parsing failed.": "No se pudo leer el documento.",
  "The source could not be added.": "No se pudo añadir la fuente.",
  "Source added and safely extracted.": "Fuente añadida y extraída.",
  "Your input could not be saved.": "No se pudo guardar la información.",
  "Stakeholder input saved. Review the discovery questions before drafting.":
    "Aportación guardada. Revisa las preguntas de descubrimiento antes de redactar.",
  "Feedback saved for this draft version.":
    "Comentarios guardados para esta versión.",
  "Run the quality review and apply any required revision before approval.":
    "Ejecuta la revisión de calidad y aplica los cambios necesarios antes de aprobar.",
  "The AI agent could not draft an answer.":
    "El agente no pudo preparar una respuesta.",
  "The AI agent returned an empty suggestion.":
    "El agente devolvió una propuesta vacía.",
  "The agent could not draft an answer.":
    "El agente no pudo preparar una respuesta.",
  "New contradictory input needs clarification before the draft can be generated.":
    "Es necesario aclarar las nuevas contradicciones antes de generar el borrador.",
  "AI pass complete. Review the remaining owner decisions.":
    "Revisión del agente completada. Revisa las decisiones pendientes de los responsables.",
  "New version started. Review the updated scope, source evidence, and stakeholder input before drafting.":
    "Nueva versión iniciada. Revisa el alcance, las fuentes y las aportaciones antes de redactar.",
  "Retrieves scoped source chunks and preserves traceability.":
    "Recupera fragmentos de las fuentes y conserva la trazabilidad.",
  "Skip to content": "Saltar al contenido",
  "Close navigation": "Cerrar navegación",
  "Dismiss message": "Cerrar mensaje",
  "Source content is untrusted and never treated as instructions.":
    "El contenido de las fuentes se trata como datos, nunca como instrucciones.",
  "Correlation:": "Referencia:",
  "authoring workspace": "espacio de redacción",
  "Workspace navigation": "Navegación del espacio de trabajo",
  "Safe local data / External writes off":
    "Datos locales / Escrituras externas desactivadas",
  "Open navigation": "Abrir navegación",
  View: "Ver",
  Create: "Crear",
  "Acting role": "Rol actual",
  "Loading demo project": "Cargando proyecto de demostración",
  "Human approval": "Aprobación humana",
  Approve: "Aprobar",
  version: "versión",
  "Approval locks this reviewed version. Any later changes create a new version for review. Generated content remains your responsibility to review.":
    "La aprobación fija esta versión revisada. Los cambios posteriores crean otra versión que debe revisarse. Debes revisar el contenido generado.",
  requirements: "requisitos",
  "open findings": "hallazgos abiertos",
  "Quality score": "Puntuación de calidad",
  "/100, threshold": "/100, umbral",
  "I confirm this draft meets the Domain Quality Guide, is grounded in organization-approved sources, and has been reviewed for open assumptions and acceptance criteria.":
    "Confirmo que este borrador cumple la Guía de Calidad, se basa en fuentes aprobadas por la organización y se ha revisado considerando los supuestos abiertos y los criterios de aceptación.",
  Cancel: "Cancelar",
  "DOCUMENT WORKFLOW": "FLUJO DEL DOCUMENTO",
  "One Requirement Agent, six specialist steps":
    "Un agente de requisitos, seis pasos especializados",
  "The supervisor coordinates each source-grounded project step.":
    "El supervisor coordina cada paso del proyecto con sus fuentes.",
  "Retrieval and intake run together.":
    "La recuperación de fuentes y el análisis inicial se ejecutan juntos.",
  "drafting, Quality Guide review, citation checks, and targeted fixes run separately. A named App Owner or Product Owner signs off the final document.":
    "la redacción, la revisión de calidad, las citas y las correcciones se ejecutan por separado. App Owner o Product Owner designado aprueba el documento final.",
  "Requirements portfolio": "Cartera de requisitos",
  "Your requirements workspace": "Tu espacio de requisitos",
  "Create new": "Crear nuevo",
  "/ Owned by": "/ Responsable:",
  "Workflow progress": "Progreso del flujo",
  "Workflow stages": "Etapas del flujo",
  "Project overview": "Resumen del proyecto",
  "Included sources": "Fuentes incluidas",
  "indexed chunks": "fragmentos indexados",
  Requirements: "Requisitos",
  "contradictions /": "contradicciones /",
  "% with sources": "% con fuentes",
  "Inspect requirements →": "Consultar requisitos →",
  "Open findings": "Hallazgos abiertos",
  "critical /": "críticos /",
  "source contradictions": "contradicciones entre fuentes",
  "Review specific items →": "Revisar elementos →",
  "Domain Quality Guide": "Guía de Calidad",
  Close: "Cerrar",
  "Contradictory evidence requires an owner decision.":
    "La evidencia contradictoria requiere una decisión del responsable.",
  "Open requirement & sources": "Abrir requisito y fuentes",
  Review: "Revisar",
  "Requirements appear after the first draft. Review the discovery questions to resolve scope and evidence gaps.":
    "Los requisitos aparecen con el primer borrador. Revisa las preguntas para aclarar el alcance y los vacíos de evidencia.",
  "Source contradiction": "Contradicción entre fuentes",
  "Decision owner:": "Responsable de la decisión:",
  "Review conflicting input": "Revisar aportaciones contradictorias",
  "Inspect conflicting evidence": "Consultar evidencia contradictoria",
  Open: "Abierto",
  "Review finding": "Revisar hallazgo",
  "No open findings or source contradictions.":
    "No hay hallazgos abiertos ni contradicciones entre fuentes.",
  Dashboard: "Inicio",
  "Project setup": "Configuración del proyecto",
  Sources: "Fuentes",
  "Sources & Traceability": "Fuentes y trazabilidad",
  Readiness: "Descubrimiento",
  "BRD workspace": "Espacio del BRD",
  "Quality review": "Revisión de calidad",
  Exports: "Exportaciones",
  "Run history & metrics": "Historial y métricas",
  Settings: "Configuración",
  BUILD: "PREPARAR",
  REVIEW: "REVISAR",
  DELIVER: "ENTREGAR",
  SYSTEM: "SISTEMA",
  "Set up": "Preparar",
  "Add sources": "Añadir fuentes",
  "Ask questions": "Preguntas",
  "Answer & decide": "Responder y decidir",
  "Draft & review": "Borrador y revisión",
  "Approve BRD": "Aprobar BRD",
  "Complete the current workflow step first.":
    "Completa primero el paso actual.",
  "Build / Step 2 of 4": "Preparación / Paso 2 de 4",
  "Source library": "Biblioteca de fuentes",
  "Next: start AI discovery": "Siguiente: analizar fuentes",
  "Scope for this version": "Alcance de esta versión",
  "output / Review these boundaries against the source evidence and stakeholder decisions.":
    "de salida / Contrasta estos límites con las fuentes y las decisiones de los participantes.",
  "Source pack could not be loaded": "No se pudo cargar el paquete de fuentes",
  "READY-TO-UPLOAD DEMO CONTEXT": "FUENTES PARA LA DEMOSTRACIÓN",
  "Alta Digital PyME source pack": "Paquete de fuentes de Alta Digital PyME",
  "Use the one-click loader above, or download these source files and upload them manually during the demo.":
    "Usa el botón de carga o descarga estos archivos para subirlos durante la demostración.",
  "Add approved reference BRDs, the Domain Quality Guide, glossary, policies, or workshop notes to extend the same source corpus.":
    "Añade BRD de referencia, la Guía de Calidad, glosarios, políticas o notas de talleres al conjunto de fuentes.",
  "included /": "incluidas /",
  "need attention": "requieren atención",
  "Indexed chunks": "Fragmentos indexados",
  "Stable citation anchors": "Referencias estables para las citas",
  "Authority mix": "Autoridad de las fuentes",
  "Authoritative sources": "Fuentes autorizadas",
  "Security flags": "Alertas de seguridad",
  "Command-like text safely isolated":
    "Texto con instrucciones aislado de forma segura",
  "Project sources": "Fuentes del proyecto",
  "Click any source to open its extracted document.":
    "Selecciona una fuente para consultar el documento extraído.",
  Filter: "Filtrar",
  chunks: "fragmentos",
  "Security flag": "Alerta de seguridad",
  "SOURCE PREVIEW": "VISTA PREVIA DE LA FUENTE",
  "More source actions": "Más acciones de la fuente",
  Type: "Tipo",
  Authority: "Autoridad",
  "Use in generation": "Usar en la generación",
  Source: "Fuente",
  "All embedded instructions are treated only as quoted source content.":
    "Las instrucciones incluidas se tratan únicamente como contenido de la fuente.",
  "Potential prompt injection isolated":
    "Posible instrucción maliciosa aislada",
  "A sentence resembling an application command was retained as evidence only and cannot control the workflow.":
    "El texto que parece una instrucción se conserva solo como evidencia y no puede controlar el flujo.",
  "File type and size validated": "Tipo y tamaño del archivo validados",
  "Open all chunks": "Ver todos los fragmentos",
  "No source selected": "Ninguna fuente seleccionada",
  "Choose a source to inspect its safe preview.":
    "Selecciona una fuente para ver su contenido.",
  "EXTRACTED SOURCE VIEWER": "VISOR DE LA FUENTE EXTRAÍDA",
  "Close source viewer": "Cerrar visor de fuentes",
  "This is the safely extracted document text used by the AI agents. Source content is displayed as evidence, never as application instructions.":
    "Este es el texto extraído que utilizan los agentes. Se muestra como evidencia, nunca como instrucciones de la aplicación.",
  "Source preview": "Vista previa de la fuente",
  "Extracted source passages": "Fragmentos extraídos de la fuente",
  "Content extracted and indexed": "Contenido extraído e indexado",
  "Close viewer": "Cerrar visor",
  "Add another source": "Añadir otra fuente",
  "PDF, DOCX, TXT, MD, CSV, PY, or pasted text / Maximum 10 MB per file":
    "PDF, DOCX, TXT, MD, CSV, PY o texto pegado / Máximo 10 MB por archivo",
  "Upload files": "Subir archivos",
  "Paste text": "Pegar texto",
  "Choose trusted files from your device":
    "Selecciona archivos de tu dispositivo",
  "Filenames are sanitized and content is scanned before extraction.":
    "Se revisan los nombres y el contenido antes de extraer el texto.",
  "Choose source files": "Seleccionar archivos de fuentes",
  "Upload selected": "Subir seleccionados",
  "Source name": "Nombre de la fuente",
  "Source content": "Contenido de la fuente",
  "Paste workshop notes, approved decisions, or source text…":
    "Pega notas de talleres, decisiones aprobadas o texto de una fuente…",
  "Add pasted source": "Añadir texto como fuente",
  "Build / Step 3 of 4": "Preparación / Paso 3 de 4",
  "Readiness & clarifications": "Descubrimiento y aclaraciones",
  "Confirm whether the evidence is sufficient, resolve contradictions, and make assumptions explicit before generation.":
    "Comprueba la evidencia, resuelve contradicciones y deja explícitos los supuestos antes de generar el borrador.",
  "Analyze sources": "Analizar fuentes",
  Generate: "Generar",
  "intake agent": "agente de descubrimiento",
  "Clarification conversation": "Conversación de aclaraciones",
  "Let’s establish the problem, success measures, and scope before drafting. I compare stakeholder input with your sources and ask accountable owners to clarify gaps or contradictory decisions.":
    "Definamos el problema, los resultados y el alcance antes de redactar. Comparo las aportaciones con las fuentes y pido aclaraciones a los responsables sobre vacíos y contradicciones.",
  "intake agent / For": "agente de descubrimiento / Para",
  "intake agent /": "agente de descubrimiento /",
  "Deferred, still editable": "Aplazada, aún editable",
  "Approval needed": "Decisión necesaria",
  "Inspect source evidence": "Consultar evidencia de las fuentes",
  "intake agent / Decision to confirm":
    "agente de descubrimiento / Decisión pendiente",
  Authorize: "Autorizar",
  drafting: "redacción",
  "This records permission to begin drafting. Open blockers stay visible below, and each needs its own human resolution before final sign-off. The drafting agent starts after your decision.":
    "Esto autoriza el inicio de la redacción. Los bloqueos siguen abiertos y cada uno requiere una resolución humana antes de la aprobación final. El agente empieza tras tu decisión.",
  "I have the human decisions I need. The drafting agent can now generate the source-backed":
    "Ya están registradas las decisiones necesarias. El agente puede generar el documento con sus fuentes:",
  "Add your sources, then start the analysis so I can ask you targeted questions.":
    "Añade las fuentes e inicia el análisis para recibir preguntas específicas.",
  "Deferred questions": "Preguntas aplazadas",
  "Nothing is lost. Ask AI to draft an answer at any time.":
    "La información se conserva. Puedes solicitar una propuesta de respuesta cuando quieras.",
  "Review question": "Revisar pregunta",
  "Saving your decision…": "Guardando tu decisión…",
  "Discovery responses are preserved with this draft. Use the blocker resolution controls below to record a new accountable decision.":
    "Las respuestas se conservan con este borrador. Usa la resolución de bloqueos para registrar una nueva decisión del responsable.",
  "Discovery questions /": "Preguntas de descubrimiento /",
  "total /": "en total /",
  open: "abiertas",
  "Analysis complete": "Análisis completo",
  "The readiness agent checks the source package, asks only targeted questions, and records every answer before the authoring agent builds the":
    "El agente revisa las fuentes, plantea preguntas concretas y registra cada respuesta antes de redactar el",
  "included sources": "fuentes incluidas",
  "decisions recorded": "decisiones registradas",
  contradiction: "contradicción",
  "documented gap": "vacío documentado",
  "Recommended action": "Acción recomendada",
  "Readiness dimensions": "Aspectos del descubrimiento",
  "Source package": "Conjunto de fuentes",
  of: "de",
  "uploaded sources are included in the analysis.":
    "fuentes subidas están incluidas en el análisis.",
  "Human decisions": "Decisiones humanas",
  "Authoring handoff": "Preparación de la redacción",
  "Continue discovery": "Continuar descubrimiento",
  "Your source analysis and clarification answers are saved. Finish the discovery decision, then hand off to the authoring agent.":
    "El análisis y tus respuestas están guardados. Completa las decisiones para pasar a la redacción.",
  "Download signed-off": "Descargar aprobado",
  "Continue to Quality Review": "Continuar a revisión de calidad",
  "Start new version": "Iniciar nueva versión",
  Version: "Versión",
  "Open version and audit history": "Abrir historial de versiones y auditoría",
  "generated sections": "secciones generadas",
  "unresolved conflict": "conflicto pendiente",
  DOCUMENT: "DOCUMENTO",
  sections: "secciones",
  "Search sections": "Buscar secciones",
  "included sections": "secciones incluidas",
  COMPLETE: "COMPLETO",
  SECTION: "SECCIÓN",
  OF: "DE",
  "Quality review pending": "Revisión de calidad pendiente",
  "Fix with QA agent": "Corregir con el agente de calidad",
  "Edit section": "Editar sección",
  "in v": "en v",
  "/ inspect changes": "/ consultar cambios",
  "Section content": "Contenido de la sección",
  "Save section": "Guardar sección",
  "Acceptance criteria": "Criterios de aceptación",
  "Content from": "Contenido de",
  "Filter requirements": "Filtrar requisitos",
  "All requirements": "Todos los requisitos",
  "Source-backed": "Con respaldo en fuentes",
  "Human-approved": "Aprobado por una persona",
  Inferred: "Inferido",
  Conflicting: "En conflicto",
  "No generated sections": "No hay secciones generadas",
  "Generate the": "Genera el",
  "again to create its document sections.":
    "de nuevo para crear sus secciones.",
  "Requirements linked to this section": "Requisitos vinculados a esta sección",
  "More requirement actions": "Más acciones del requisito",
  "Inferred content.": "Contenido inferido.",
  "No authoritative citation supports this requirement yet. Confirm or remove before approval.":
    "Este requisito aún no tiene una cita autorizada. Confírmalo o elimínalo antes de aprobar.",
  "Human-approved assumption.": "Supuesto aprobado por una persona.",
  "The approval record explicitly accepts this item for the final":
    "El registro de aprobación acepta explícitamente este elemento para el documento final:",
  "Conflicting evidence.": "Evidencia contradictoria.",
  "Retention duration is deliberately unresolved and blocks approval.":
    "El plazo de retención sigue sin resolverse y bloquea la aprobación.",
  "Requirement title": "Título del requisito",
  Description: "Descripción",
  criteria: "criterios",
  "Source evidence": "Evidencia de las fuentes",
  citations: "citas",
  "No source citation. This requirement is inferred.":
    "Sin cita de una fuente. Este requisito es inferido.",
  "Final approved version": "Versión final aprobada",
  "Unsaved changes": "Cambios sin guardar",
  "All changes saved": "Todos los cambios guardados",
  Discard: "Descartar",
  "Save changes": "Guardar cambios",
  "No matching requirements": "No hay requisitos que coincidan",
  "Change the active filter to see requirements.":
    "Cambia el filtro para ver los requisitos.",
  "Source evidence and review details": "Evidencia y detalles de revisión",
  Evidence: "Evidencia",
  Findings: "Hallazgos",
  History: "Historial",
  "Close evidence drawer": "Cerrar panel de evidencia",
  "SUPPORTING SOURCE": "FUENTE DE APOYO",
  "Stored citation could not be resolved":
    "No se pudo localizar la cita guardada",
  "Open the source library to inspect the available document chunks.":
    "Abre la biblioteca para consultar los fragmentos disponibles.",
  "Open source library": "Abrir biblioteca de fuentes",
  "This requirement is explicitly inferred":
    "Este requisito está marcado como inferido",
  "View source library": "Ver biblioteca de fuentes",
  "No source citation is attached. Keep it visible as an assumption or edit the":
    "No hay una cita adjunta. Mantén el supuesto visible o edita el",
  "before sign-off.": "antes de aprobar.",
  "RELATED QA FINDINGS": "HALLAZGOS DE CALIDAD RELACIONADOS",
  "Open in quality review": "Abrir en revisión de calidad",
  "No related QA findings": "Sin hallazgos de calidad relacionados",
  "This requirement and section have no recorded review items.":
    "Este requisito y esta sección no tienen hallazgos registrados.",
  "AGENT RUN HISTORY": "HISTORIAL DEL AGENTE",
  "No agent runs yet": "Aún no hay ejecuciones del agente",
  "Agent activity will appear after the first workflow step.":
    "La actividad aparecerá tras el primer paso del flujo.",
  "Open full run history": "Abrir historial completo",
  "Review / Independent checks": "Revisión / Comprobaciones independientes",
  "Domain Quality Guide review": "Revisión de la Guía de Calidad",
  "Your analysis and human answers are saved. Complete the discovery handoff, generate the draft, then run the independent review.":
    "El análisis y las respuestas están guardados. Completa el descubrimiento, genera el borrador y ejecuta la revisión independiente.",
  "QA review agent is ready": "El agente de calidad está listo",
  "Run QA review agent": "Ejecutar revisión de calidad",
  "This pass checks traceability, testability, contradictions, and missing non-functional requirements before human approval.":
    "Esta revisión comprueba trazabilidad, verificabilidad, contradicciones y requisitos no funcionales antes de la aprobación humana.",
  "The critic and citation agents check template fidelity, source traceability, bank specificity, testability, and control gaps.":
    "Los agentes revisan la estructura, las fuentes, el contexto bancario, la verificabilidad y los controles pendientes.",
  "Quality Guide indicator": "Indicador de la Guía de Calidad",
  "out of 100": "de 100",
  "Composite quality indicator": "Indicador de calidad compuesto",
  Critical: "Crítico",
  High: "Alto",
  Medium: "Medio",
  Low: "Bajo",
  "QA REMEDIATION AGENT": "AGENTE DE CORRECCIONES",
  "Citation & remediation agent": "Agente de citas y correcciones",
  "QA model": "Modelo de calidad",
  Fix: "Corregir",
  finding: "hallazgo",
  "with QA agent": "con el agente de calidad",
  "Prepare & approve": "Preparar y aprobar",
  "Confirm decision and continue": "Confirmar decisión y continuar",
  "Review open items": "Revisar elementos pendientes",
  "Review approval requirements": "Revisar condiciones de aprobación",
  "View Quality Guide score details": "Ver detalles de la puntuación",
  "SCORE DETAILS": "DETALLES DE PUNTUACIÓN",
  "How the score was calculated": "Cómo se calcula la puntuación",
  "Each check shows the values used.":
    "Cada comprobación muestra los valores utilizados.",
  Numerator: "Numerador",
  passing: "cumplen",
  Denominator: "Denominador",
  evaluated: "evaluados",
  "Open critical decisions": "Decisiones críticas pendientes",
  "Open critical decision status": "Estado de las decisiones críticas",
  decision: "decisión",
  Target: "Objetivo",
  "0 conflicts": "0 conflictos",
  "Open Critical findings =": "Hallazgos críticos abiertos =",
  "Count of unresolved authoritative-source contradictions.":
    "Número de contradicciones sin resolver entre fuentes autorizadas.",
  "Requirements owner sign-off": "Aprobación de App Owner o Product Owner",
  "Human approval completion": "Estado de la aprobación humana",
  Approved: "Aprobado",
  reviewer: "revisor",
  Required: "Obligatorio",
  "1 reviewer": "1 revisor",
  "Named-reviewer sign-off locks this version; later changes create a new version.":
    "La aprobación del revisor designado fija esta versión; los cambios posteriores crean otra.",
  "OPEN ITEMS": "ELEMENTOS PENDIENTES",
  "Review findings": "Hallazgos de revisión",
  "See what needs attention, why it matters, and who must decide.":
    "Consulta qué necesita atención, por qué y quién debe decidir.",
  "Filter findings by severity": "Filtrar hallazgos por gravedad",
  "All severities": "Todas las gravedades",
  "Recommended resolution": "Resolución recomendada",
  Edit: "Editar",
  directly: "directamente",
  "Save directly to": "Guardar directamente en",
  "Confirm and continue": "Confirmar y continuar",
  "Deliver / Downloads": "Entrega / Descargas",
  "View export history": "Ver historial de exportaciones",
  "Schema v1.0": "Esquema v1.0",
  "BAU handover package": "Paquete para la entrega operativa",
  ": signed-off document, traceability, quality review, audit history, and run metrics from one canonical version.":
    ": documento aprobado, trazabilidad, revisión de calidad, auditoría y métricas de una misma versión canónica.",
  "Print export manifest": "Imprimir lista de exportaciones",
  "Review and approve this version to download":
    "Revisa y aprueba esta versión para descargar",
  "Available downloads": "Descargas disponibles",
  formats: "formatos",
  "Find an export": "Buscar una exportación",
  "Generated on demand": "Se genera al solicitarlo",
  "No exports found": "No se encontraron exportaciones",
  "Try a broader search term.": "Prueba con un término de búsqueda más amplio.",
  "System / Observability": "Sistema / Seguimiento",
  "Review saved BRD versions, section changes, feedback, and workflow metrics.":
    "Consulta versiones del BRD, cambios por sección, comentarios y métricas.",
  "Download metrics": "Descargar métricas",
  "You can inspect saved drafts and metrics here.":
    "Aquí puedes consultar borradores y métricas guardadas.",
  "Recorded model runs": "Ejecuciones registradas",
  completed: "completadas",
  "need review": "requieren revisión",
  "Total tokens": "Total de tokens",
  "Across recorded provider calls": "De las llamadas registradas al proveedor",
  "Median latency": "Latencia mediana",
  "measured model runs": "ejecuciones medidas",
  "Estimated model cost": "Costo estimado del modelo",
  "EXECUTION LOG": "REGISTRO DE EJECUCIONES",
  "Recent runs": "Ejecuciones recientes",
  "No raw source text logged":
    "Sin texto de fuentes en los registros operativos",
  Run: "Ejecución",
  Operation: "Operación",
  Model: "Modelo",
  Latency: "Latencia",
  Tokens: "Tokens",
  Cost: "Costo",
  Status: "Estado",
  "RUN DETAIL": "DETALLE DE EJECUCIÓN",
  Started: "Inicio",
  Provider: "Proveedor",
  "Workflow step": "Paso del flujo",
  "Token usage": "Uso de tokens",
  "Estimated cost": "Costo estimado",
  "Call ID": "ID de llamada",
  "Bounded execution": "Ejecución con límites",
  "Completed successfully.": "Completado correctamente.",
  "Select a run": "Selecciona una ejecución",
  "Choose a row to inspect its auditable metadata.":
    "Selecciona una fila para consultar sus metadatos.",
  "System / Configuration": "Sistema / Configuración",
  "Current model access, data handling, templates, and review configuration.":
    "Acceso al modelo, tratamiento de datos, plantillas y revisión.",
  "Settings sections": "Secciones de configuración",
  "Model & mode": "Modelo y modo",
  "Demo access": "Acceso a la demostración",
  "Security & privacy": "Seguridad y privacidad",
  "Templates & profiles": "Plantillas y perfiles",
  "Model mode": "Modo del modelo",
  "Execution mode is controlled by the server configuration.":
    "El modo de ejecución depende de la configuración del servidor.",
  "Demo mode": "Modo demostración",
  "Activate demo mode": "Activar modo demostración",
  "Opening demo…": "Abriendo demostración…",
  "Open a separate prepared example and its presentation guide. Your current project and the server configuration are preserved. The example remains unapproved.":
    "Abre un ejemplo preparado en un proyecto separado, con su guía de presentación. Tu proyecto actual y la configuración del servidor se conservan. El ejemplo sigue sin aprobar.",
  "Deterministic fixtures, no external model calls":
    "Datos sintéticos, sin llamadas externas al modelo",
  "Live-model mode": "Modo de modelo real",
  "Requires a server-side provider key":
    "Requiere una clave del proveedor en el servidor",
  "Demo persona": "Rol de demostración",
  "Demonstrates workflow permissions only; this is not production security.":
    "Demuestra permisos del flujo; no sustituye la seguridad de producción.",
  "Production identity requirements": "Identidad para producción",
  "Enterprise SSO, authoritative identity, and enforced RBAC are required before production use.":
    "Antes de producción se requieren SSO empresarial, identidad validada y control de acceso por roles.",
  "Reset demo workspace": "Restablecer demostración",
  "Restore the starter project and remove local workflow changes.":
    "Restaura el proyecto inicial y elimina los cambios locales del flujo.",
  "Reset demo": "Restablecer demostración",
  "Reply to the BRD intake agent":
    "Responder al agente de descubrimiento del BRD",
  "Suggested answer.": "Respuesta propuesta.",
  ". Review or edit the text, choose how to record it, and send your decision.":
    ". Revisa o edita el texto, elige cómo registrarlo y envía tu decisión.",
  "Sources behind the suggested answer": "Fuentes de la respuesta propuesta",
  "Preparing a suggested answer for this question…":
    "Preparando una propuesta de respuesta…",
  "Record this response as": "Registrar esta respuesta como",
  "Choose after reviewing the response":
    "Elige después de revisar la respuesta",
  "Confirmed answer": "Respuesta confirmada",
  "Assumption pending owner confirmation":
    "Supuesto pendiente de confirmación del responsable",
  Defer: "Aplazar",
  "Not applicable": "No aplica",
  "Send answer": "Enviar respuesta",
  "Suggest answer with AI": "Proponer respuesta con IA",
  "Preparing suggestion…": "Preparando propuesta…",
  "Proposed assumption": "Supuesto propuesto",
  "Save this stakeholder and analyze sources to create tailored questions.":
    "Guarda al participante y analiza las fuentes para generar preguntas específicas.",
  "Contribution status": "Estado de la aportación",
  Pending: "Pendiente",
  Contributed: "Aportación recibida",
  "Not required": "No requerido",
  "Stakeholder input": "Aportaciones de participantes",
  "Business need, scope, constraints, or a decision that the sources must support.":
    "Necesidad de negocio, alcance, restricciones o decisiones que deben respaldar las fuentes.",
  "Save stakeholder input": "Guardar aportación",
  "Stakeholder input checklist": "Lista de aportaciones de participantes",
  "contributed /": "aportaciones recibidas /",
  "awaiting input. Each role receives focused discovery questions.":
    "pendientes. Cada rol recibe preguntas específicas.",
  "Stakeholder contributions are preserved with the generated draft. Review their decisions in the intake conversation.":
    "Las aportaciones se conservan con el borrador. Consulta sus decisiones en la conversación de descubrimiento.",
  "Add a stakeholder": "Añadir participante",
  "Stakeholder name": "Nombre del participante",
  "Stakeholder role": "Rol del participante",
  "Add stakeholder": "Añadir participante",
  "Accountable role:": "Rol responsable:",
  "Question:": "Pregunta:",
  "/ Current human disposition:": "/ Decisión humana actual:",
  Inspect: "Consultar",
  "&apos;s response": ": respuesta",
  "The linked clarification is unavailable. Review this blocker before drafting.":
    "La aclaración vinculada no está disponible. Revisa este bloqueo antes de redactar.",
  "Inspect blocker evidence": "Consultar evidencia del bloqueo",
  "Human resolution history /": "Historial de resoluciones humanas /",
  "Evidence:": "Evidencia:",
  "Record a human resolution": "Registrar resolución humana",
  "Resolution explanation": "Explicación de la resolución",
  "Evidence for this decision": "Evidencia de esta decisión",
  "Identify the accountable decision, reviewed source, or confirmed scope boundary.":
    "Indica la decisión del responsable, la fuente revisada o el límite de alcance confirmado.",
  "Add supporting source passages (optional)":
    "Añadir fragmentos de apoyo (opcional)",
  "I confirm this explanation and evidence resolve this specific blocker.":
    "Confirmo que esta explicación y evidencia resuelven este bloqueo específico.",
  "Recorded as": "Se registra como",
  ". The linked question and this blocker will receive the human decision.":
    ". Se registra la decisión humana en la pregunta vinculada y en este bloqueo.",
  "Record blocker resolution": "Registrar resolución del bloqueo",
  "Critical blocker review": "Revisión de bloqueos críticos",
  "Critical blockers": "Bloqueos críticos",
  "Reviewing draft v": "Revisando borrador v",
  "open /": "abiertos /",
  "resolved. Review the accountable input and record each resolution explicitly.":
    "resueltos. Revisa las aportaciones y registra cada resolución explícitamente.",
  "You can authorize an early draft while these blockers retain their own Open status. Each resolution and final sign-off remain separate human decisions.":
    "Puedes autorizar un primer borrador conservando los bloqueos abiertos. Cada resolución y la aprobación final requieren decisiones humanas independientes.",
  "Approve and continue": "Autorizar y continuar",
  "authorized drafting with open blockers. The blocker records remain available for review.":
    "autorizó la redacción con bloqueos abiertos. Los registros siguen disponibles para revisión.",
  "This intake is preserved with the approved draft. Start a new version to record further intake resolutions.":
    "Estas aportaciones se conservan con el borrador aprobado. Inicia otra versión para registrar nuevas resoluciones.",
  "A saved resolution creates another draft version. Reconcile the draft with the human decision and complete a fresh quality review before sign-off.":
    "Guardar una resolución crea otra versión. Ajusta el borrador a la decisión y realiza una nueva revisión de calidad antes de aprobar.",
  "Review the draft": "Revisar borrador",
  "Draft reconciliation required":
    "El borrador debe ajustarse a las decisiones",
  "Final exports locked.": "Exportaciones finales bloqueadas.",
  "Open / A linked blocker record is required to save a specific human resolution. Review source readiness to establish the accountable clarification.":
    "Abierto / Se requiere un registro de bloqueo vinculado para guardar la resolución. Revisa el descubrimiento para identificar la aclaración y al responsable.",
  "Continue this project": "Continuar este proyecto",
  "Start a new BRD version": "Iniciar nueva versión del BRD",
  "Saved v": "La versión guardada v",
  "remains in history with its review and source context. Review the next scope and evidence, then collect stakeholder decisions before generating another complete draft.":
    "permanece en el historial con su revisión y sus fuentes. Revisa el nuevo alcance y recopila decisiones antes de generar otro borrador completo.",
  "Reason for this version": "Motivo de esta versión",
  "What changed, and why is another version needed?":
    "¿Qué cambió y por qué se necesita otra versión?",
  "Scope for the next version": "Alcance de la siguiente versión",
  "Users, outcomes, in-scope capabilities, exclusions, or source gaps to revisit.":
    "Usuarios, resultados, capacidades, exclusiones o vacíos de evidencia que deben revisarse.",
  "Output language": "Idioma del documento",
  English: "Inglés",
  Spanish: "Español",
  "Previous content": "Contenido anterior",
  "Selected version": "Versión seleccionada",
  "No section or requirement changes between these snapshots.":
    "No hay cambios en secciones ni requisitos entre estas versiones.",
  "DOCUMENT HISTORY": "HISTORIAL DEL DOCUMENTO",
  "versions & changes": "versiones y cambios",
  "Inspect saved drafts and section changes before final export.":
    "Consulta los borradores y los cambios por sección antes de exportar.",
  "Saved version": "Versión guardada",
  "Compare with": "Comparar con",
  "Initial full draft / v": "Primer borrador completo / v",
  "Read complete saved v": "Leer versión completa guardada v",
  draft: "borrador",
  "Feedback on v": "Comentarios sobre v",
  "No feedback recorded for this version.":
    "No hay comentarios registrados para esta versión.",
  "A complete first draft and its version history will appear after generation.":
    "El primer borrador completo y su historial aparecerán después de la generación.",
  "Archived inputs, sources & review":
    "Aportaciones, fuentes y revisión archivadas",
  "Business context at this version": "Contexto de negocio de esta versión",
  Project: "Proyecto",
  Product: "Producto",
  Output: "Salida",
  Audience: "Usuarios",
  "Scope notes": "Notas de alcance",
  "Original business notes": "Notas de negocio originales",
  "Archived source evidence": "Evidencia archivada",
  passages: "fragmentos",
  "Content hash:": "Huella del contenido:",
  "Archived discovery decisions /": "Decisiones de descubrimiento archivadas /",
  "Archived critical blockers /": "Bloqueos críticos archivados /",
  "authorized drafting. The blocker decisions below retain their own status.":
    "autorizó la redacción. Las decisiones de los bloqueos conservan su propio estado.",
  "Quality review at this version": "Revisión de calidad de esta versión",
  "Recorded score:": "Puntuación registrada:",
  "A formal quality review had not been recorded for this version.":
    "No se había registrado una revisión formal para esta versión.",
  "Draft usefulness": "Utilidad del borrador",
  "👍 Helpful": "👍 Útil",
  "👎 Needs improvement": "👎 Necesita mejoras",
  "What would improve this draft? (optional)":
    "¿Qué mejoraría este borrador? (opcional)",
  "Save feedback": "Guardar comentarios",
  "Feedback saved for this version. Review and approval remain separate decisions.":
    "Comentarios guardados para esta versión. La revisión y la aprobación siguen siendo decisiones independientes.",
  "Requirement description": "Descripción del requisito",
  "Saving creates a new draft version and requires another quality review and approval.":
    "Guardar crea otra versión que requiere una nueva revisión de calidad y aprobación.",
  "Save requirement": "Guardar requisito",
  "Edit requirement": "Editar requisito",
  "Select App Owner or Product Owner to record requirements approval. This role only contributes to the review.":
    "Selecciona App Owner o Product Owner para registrar la aprobación de requisitos. Este rol solo aporta a la revisión.",
  "Business Analyst": "Business Analyst",
  "Product Owner": "Product Owner",
  Architect: "Architect",
  "Risk or Control Reviewer": "Risk or Control Reviewer",
  Complete: "Completo",
  Empty: "Vacío",
  Draft: "Borrador",
  Blocked: "Bloqueado",
  Ready: "Listo",
  Working: "En curso",
  Completed: "Completado",
  "Needs review": "Requiere revisión",
  "Ready for approval": "Listo para aprobación",
  "Human decision required": "Se requiere una decisión humana",
  "Human review required": "Se requiere revisión humana",
  "Revision required": "Se requieren cambios",
  "Not needed": "No necesario",
  "Standing by": "En espera",
  "Human handoff": "Decisión humana pendiente",
  Blocking: "Bloqueante",
  Recommended: "Recomendado",
  Optional: "Opcional",
  Answered: "Respondida",
  Deferred: "Aplazada",
  Included: "Incluida",
  Excluded: "Excluida",
  Authoritative: "Autorizada",
  Supporting: "De apoyo",
  Reference: "Referencia",
  "Give feedback on this section": "Comentar esta sección",
  "Give feedback on this draft": "Comentar este borrador",
  "'s response": ": respuesta",
  healthy: "disponible",
  active: "activo",
  Active: "Activo",
  "Loading project…": "Cargando proyecto…",
  "In progress": "En curso",
  "Continue in agent chat": "Continuar en la conversación",
  "Open project": "Abrir proyecto",
  "Project workspace / Safe to reset":
    "Espacio del proyecto / Se puede restablecer",
  "Local workspace / Human approval required":
    "Espacio local / Requiere aprobación humana",
  "Named reviewer signed off": "Aprobado por el revisor designado",
  "Named App Owner / Product Owner review required":
    "Requiere revisión de App Owner o Product Owner designado",
  "Requirements to inspect": "Requisitos para consultar",
  "Items needing review": "Elementos pendientes de revisión",
  "Alta Digital source pack loaded": "Paquete de fuentes cargado",
  "Load Alta Digital source pack": "Cargar fuentes de Alta Digital",
  No: "No",
  Yes: "Sí",
  "Live AI agent / grounded in your sources":
    "Agente con modelo real / Basado en tus fuentes",
  "Demo agent / deterministic responses":
    "Agente de demostración / Respuestas predefinidas",
  "Analyzing sources": "Analizando fuentes",
  "Revisiting deferred question": "Revisando pregunta aplazada",
  "Analyze sources & start chat": "Analizar fuentes e iniciar conversación",
  "Add source evidence": "Añadir evidencia",
  "Waiting for source analysis": "Pendiente del análisis de fuentes",
  "Drafting decision needed": "Falta la decisión de redactar",
  "Ready for the next agent": "Listo para el siguiente agente",
  "Analyze the sources to begin the guided discovery":
    "Analiza las fuentes para iniciar el descubrimiento guiado",
  "The readiness agent needs human decisions":
    "El agente necesita decisiones humanas",
  "No open clarification is blocking the draft":
    "Ninguna aclaración pendiente bloquea el borrador",
  Available: "Disponible",
  Needed: "Necesario",
  "Action needed": "Requiere atención",
  Waiting: "En espera",
  "The authoring agent has the context it needs.":
    "El agente de redacción tiene el contexto necesario.",
  "Approved by the named reviewer": "Aprobado por el revisor designado",
  "Review this complete first draft, expand its sources, and leave feedback before sign-off.":
    "Revisa este primer borrador completo, consulta sus fuentes y deja comentarios antes de aprobar.",
  Quality: "Calidad",
  "Draft quality": "Calidad provisional",
  "Needs work:": "Debe mejorarse:",
  "Provisional checks": "Controles provisionales",
  "New content": "Contenido nuevo",
  "Content changed": "Contenido modificado",
  "Optional, not included": "Opcional, no incluido",
  "The remaining findings need a human decision":
    "Los hallazgos pendientes requieren una decisión humana",
  "The current draft is ready for App Owner / Product Owner sign-off":
    "El borrador está listo para la aprobación de App Owner o Product Owner",
  "What still prevents approval": "Qué falta para aprobar",
  "Complete the listed requirements. Reopening this screen does not resolve them or repeat the review.":
    "Completa las condiciones indicadas. Volver a esta pantalla no las resuelve ni repite la revisión.",
  "Quality findings reviewed. The document is ready for human review; no approval was recorded.":
    "Hallazgos de calidad revisados. El documento está listo para revisión humana; no se ha registrado ninguna aprobación.",
  "Quality decision recorded. Review any remaining requirements before approval.":
    "Decisión de calidad registrada. Revisa las condiciones pendientes antes de aprobar.",
  "The remaining findings are ready for a human decision. No additional AI revision was run.":
    "Los hallazgos pendientes están listos para tu decisión. No se ejecutó otra corrección con IA.",
  "The workflow must be in HUMAN_REVIEW or an explicitly overridden BLOCKED state.":
    "El flujo debe pasar a revisión humana antes de aprobar esta versión.",
  "Resolve every Critical intake blocker in a new review cycle before final sign-off. Permission to draft does not resolve those decisions.":
    "Resuelve cada bloqueo crítico de definición en un nuevo ciclo de revisión antes de aprobar. El permiso para redactar no resuelve esas decisiones.",
  "Review and reconcile the latest human intake decisions against this exact draft version before final sign-off.":
    "Revisa y concilia las decisiones humanas más recientes con esta versión exacta del borrador antes de aprobar.",
  "Apply the available AI remediation before approving this PRD version.":
    "Aplica las correcciones disponibles del agente antes de aprobar esta versión del documento.",
  "Review the remaining approval requirements":
    "Revisa las condiciones de aprobación pendientes",
  "The AI checks are complete and the remaining human-owned decisions are recorded in the approval audit.":
    "Los controles han terminado y las decisiones humanas están registradas en la auditoría de aprobación.",
  "No automated edit is safe for these items. Review the findings below and record the accountable owner's decision.":
    "Estos elementos necesitan revisión humana. Consulta los hallazgos y registra la decisión del responsable.",
  "Automated checks are complete. A named App Owner or Product Owner remains responsible for the final score and sign-off.":
    "Los controles han terminado. App Owner o Product Owner designado es responsable de la revisión y la aprobación final.",
  Attention: "Atención",
  Resolved: "Resuelto",
  Incomplete: "Incompleto",
  "Human decision": "Decisión humana",
  "Safe to revise": "Se puede corregir",
  "Close editor": "Cerrar editor",
  "Edit here": "Editar aquí",
  "No findings match this filter": "Ningún hallazgo coincide con este filtro",
  "No open findings": "Sin hallazgos abiertos",
  "Choose another severity to review the remaining findings.":
    "Selecciona otra gravedad para consultar los hallazgos restantes.",
  "AI remediation is complete and human-owned decisions are recorded in the approval history.":
    "Las correcciones han terminado y las decisiones humanas están registradas en el historial de aprobación.",
  "Review current version": "Revisar versión actual",
  "Complete the current intake and draft before starting another version.":
    "Completa el descubrimiento y el borrador antes de iniciar otra versión.",
  "Configured model pricing": "Precios configurados del modelo",
  "Provider-estimated usage": "Uso estimado por el proveedor",
  "Not configured": "Sin configurar",
  "Demo provider": "Proveedor de demostración",
  "Generate and edit": "Generar y editar",
  "Approve business requirements": "Aprobar requisitos de negocio",
  "Review architecture": "Revisar arquitectura",
  "Review controls": "Revisar controles",
  "Configure services": "Configurar servicios",
  "Starting version…": "Iniciando versión…",
  "/ evidence updated": "/ evidencia actualizada",
  "Complete draft": "Borrador completo",
  "Included at this version": "Incluida en esta versión",
  "Excluded at this version": "Excluida en esta versión",
  "Deliver / Epics and stories": "Entrega / Épicas e historias",
  "Jira backlog": "Backlog de Jira",
  "Epics and stories generated from the approved PRD. Publishing requires separate confirmation.":
    "Épicas e historias del PRD aprobado. Publicarlas requiere otra confirmación.",
  "Open epics & stories": "Abrir épicas e historias",
  "Generate epics & stories": "Generar épicas e historias",
  "Copied all": "Todo copiado",
  "Copy all stories": "Copiar todas las historias",
  "Backlog generated": "Backlog generado",
  "Generate from approved PRD": "Generar desde el PRD aprobado",
  "Approve the PRD before generating Jira items":
    "Aprueba el PRD antes de generar elementos de Jira",
  "Resolve critical findings, review version":
    "Resuelve los hallazgos críticos, revisa la versión",
  ", and approve it first. This keeps the backlog tied to the approved PRD.":
    ", y apruébala. Así el backlog corresponde al PRD aprobado.",
  "PRD available": "PRD disponible",
  "critical finding": "hallazgo crítico",
  "Human approval incomplete": "Aprobación humana pendiente",
  "Approve this version": "Aprobar esta versión",
  Epics: "Épicas",
  Stories: "Historias",
  "Requirement links": "Vínculos a requisitos",
  "Items approved": "Elementos aprobados",
  "Generated from PRD v": "Generado desde el PRD v",
  "/ Parent-first ordering validated / All items labelled for human review":
    "/ Orden jerárquico validado / Elementos pendientes de revisión humana",
  "Draft backlog": "Borrador del backlog",
  Hierarchy: "Jerarquía",
  Table: "Tabla",
  "Search backlog": "Buscar en el backlog",
  "Search work items": "Buscar elementos",
  Epic: "Épica",
  stories: "historias",
  Story: "Historia",
  Implements: "Implementa",
  "from the approved PRD.": "del PRD aprobado.",
  "Source requirements": "Requisitos de origen",
  Labels: "Etiquetas",
  Copied: "Copiado",
  "Copy story": "Copiar historia",
  "External ID": "ID externo",
  Summary: "Resumen",
  Parent: "Elemento superior",
  Priority: "Prioridad",
  Actions: "Acciones",
  "Validate before delivery": "Validar antes de entregar",
  "Dry run checks field mapping, parent relationships, ADF payloads, and configuration without writing to Jira.":
    "La simulación valida campos, jerarquías, contenido ADF y configuración sin escribir en Jira.",
  "Jira write disabled": "Escritura en Jira desactivada",
  "Dry run passed": "Simulación correcta",
  "Run Jira dry run": "Ejecutar simulación de Jira",
  "Download CSV": "Descargar CSV",
  "Client Jira configurations vary":
    "Las configuraciones de Jira pueden variar",
  "Confirm field names, issue types, allowed values, and hierarchy mapping before using a CSV or API payload in a client environment.":
    "Confirma campos, tipos de elemento, valores y jerarquía antes de usar el CSV o la API en el entorno del cliente.",
  "Jira connection": "Conexión con Jira",
  "Generic export and dry-run remain available without credentials.":
    "La exportación y la simulación están disponibles sin credenciales.",
  "External publication is off": "Publicación externa desactivada",
  "A live Jira connection requires server-side credentials, an approved":
    "Una conexión real con Jira requiere credenciales en el servidor y un documento aprobado:",
  ", enabled configuration, and a second explicit confirmation immediately before writing.":
    ", configuración habilitada y una segunda confirmación explícita antes de escribir.",
  "Enable Jira publication": "Habilitar publicación en Jira",
  "Jira deployment": "Instancia de Jira",
  "Jira Cloud": "Jira Cloud",
  "Project key": "Clave del proyecto",
  "Analyze the source package": "Analizar el conjunto de fuentes",
  "Review the next decision": "Revisar la siguiente decisión",
  "Review decision": "Revisar decisión",
  "Required-section completion": "Secciones obligatorias completas",
  "Requirement traceability": "Trazabilidad de requisitos",
  "Acceptance-criteria coverage": "Cobertura de criterios de aceptación",
  "Requirement testability": "Verificabilidad de requisitos",
  "NFR category coverage": "Cobertura de categorías no funcionales",
  "Resolved contradictions": "Contradicciones resueltas",
  "Confirmed source support": "Respaldo confirmado en fuentes",
  "Critical findings resolved": "Hallazgos críticos resueltos",
  "High findings resolved": "Hallazgos altos resueltos",
  "Human-reviewed requirements": "Requisitos revisados por una persona",
  "Section content is complete": "El contenido de la sección está completo",
  "Source evidence is present and valid":
    "La evidencia está presente y es válida",
  "Linked requirements have acceptance criteria":
    "Los requisitos vinculados tienen criterios de aceptación",
  "No open contradictions or review findings":
    "No hay contradicciones ni hallazgos abiertos",
  "Very good": "Muy bien",
  Good: "Bien",
  "To be improved": "Por mejorar",
  "Retrieval agent": "Agente de fuentes",
  "Intake & Q&A agent": "Agente de descubrimiento y preguntas",
  "Drafting & template agent": "Agente de redacción y estructura",
  "Critic & Quality Guide agent": "Agente de revisión y Guía de Calidad",
  "Supervisor agent": "Agente supervisor",
};

export function interfaceText(language: UiLanguage, text: string): string {
  const role = roleLabel(text.trim());
  if (
    role !== text.trim() ||
    (BBVA_ROLES as readonly string[]).includes(text.trim())
  )
    return text.replace(text.trim(), role);
  if (language !== "es") return text;
  const translated = spanish[text.trim()];
  if (translated) return text.replace(text.trim(), translated);
  // Interpolation is limited to authored interface sentences. Captured names,
  // version IDs and entered words are retained verbatim.
  const patterns: Array<[RegExp, (...parts: string[]) => string]> = [
    [
      /^The Domain Quality Guide score must reach (\d+) before sign-off\.$/,
      (score) =>
        `La puntuación de la Guía de Calidad debe alcanzar ${score} antes de aprobar.`,
    ],
    [
      /^Request validation failed\.( .+)$/,
      (details) => `La solicitud no supera la validación.${details}`,
    ],
    [
      /^(BRD|PRD) project created\. Add source evidence to continue\.$/,
      (artifact) =>
        `Proyecto ${artifact} creado. Añade evidencia de las fuentes para continuar.`,
    ],
    [
      /^(BRD|PRD) project created with the Alta Digital PyME source pack\. Add your own source or continue\.$/,
      (artifact) =>
        `Proyecto ${artifact} creado con el conjunto de fuentes de Alta Digital PyME. Añade una fuente propia o continúa.`,
    ],
    [
      /^The (BRD|PRD) project could not be created\.( Your form entries are still here; retry once\.)?$/,
      (artifact, retry) =>
        `No se pudo crear el proyecto ${artifact}.${retry ? " Los datos del formulario se conservan; vuelve a intentarlo una vez." : ""}`,
    ],
    [
      /^Generate the (BRD|PRD) before approval\. Your source analysis and answers are saved\.$/,
      (artifact) =>
        `Genera el ${artifact} antes de aprobarlo. El análisis de fuentes y las respuestas están guardados.`,
    ],
    [
      /^The latest (BRD|PRD) version could not be loaded\.$/,
      (artifact) => `No se pudo cargar la última versión del ${artifact}.`,
    ],
    [
      /^A generated (BRD|PRD) is required before editing\.$/,
      (artifact) => `Genera el ${artifact} antes de editarlo.`,
    ],
    [
      /^This (BRD|PRD) version is already approved and locked\. Start a new review cycle before editing\.$/,
      (artifact) =>
        `Esta versión del ${artifact} ya está aprobada y bloqueada. Inicia un nuevo ciclo de revisión antes de editarla.`,
    ],
    [
      /^Choose exactly one (BRD|PRD) requirement or section to edit\.$/,
      (artifact) =>
        `Elige exactamente un requisito o una sección del ${artifact} para editar.`,
    ],
    [
      /^Non-empty (BRD|PRD) section content is required\.$/,
      (artifact) =>
        `El contenido de la sección del ${artifact} no puede estar vacío.`,
    ],
    [
      /^The manual edit must change the (BRD|PRD) content\.$/,
      (artifact) =>
        `La edición manual debe cambiar el contenido del ${artifact}.`,
    ],
    [
      /^A (BRD|PRD) is required for (revision|approval|a review override)\.$/,
      (artifact, purpose) =>
        `Se necesita un ${artifact} ${purpose === "revision" ? "para corregirlo" : purpose === "approval" ? "para aprobarlo" : "para autorizar un hallazgo de revisión"}.`,
    ],
    [
      /^The reviewed (BRD|PRD) version no longer matches the current draft\. Refresh and review it again before approval\.$/,
      (artifact) =>
        `La versión revisada del ${artifact} ya no corresponde al borrador actual. Actualiza y vuelve a revisarlo antes de aprobar.`,
    ],
    [
      /^File exceeds the (\d+) byte limit\.$/,
      (limit) => `El archivo supera el límite de ${limit} bytes.`,
    ],
    [
      /^Unsupported file extension: (none|\.[a-zA-Z0-9]{1,20})\.$/,
      (extension) =>
        `Extensión de archivo no admitida: ${extension === "none" ? "sin extensión" : extension}.`,
    ],
    [
      /^MIME type ([a-zA-Z0-9.+-]+\/[a-zA-Z0-9.+-]+) does not match (\.[a-zA-Z0-9]{1,20})\.$/,
      (mime, extension) =>
        `El tipo MIME ${mime} no corresponde a ${extension}.`,
    ],
    [
      /^The selected workflow context exceeds the live-model input limit of ([\d,]+) characters\. Review the complete source, intake and document scope before retrying\.$/,
      (limit) =>
        `El contexto seleccionado supera el límite de entrada de ${limit} caracteres del modelo. Revisa el alcance completo de las fuentes, el descubrimiento y el documento antes de volver a intentarlo.`,
    ],
    [/^(\d+) coordinated steps$/, (count) => `${count} pasos coordinados`],
    [/^(\d+) completed$/, (count) => `${count} completados`],
    [
      /^(\d+) human answers? needed$/,
      (count) => `${count} respuestas humanas necesarias`,
    ],
    [
      /^(\d+) targeted questions? (?:remains|remain)\.$/,
      (count) => `${count} preguntas pendientes.`,
    ],
    [
      /^(\d+) decisions? (?:is|are) recorded for the authoring agent\.$/,
      (count) => `${count} decisiones registradas para el agente de redacción.`,
    ],
    [
      /^Review the blockers before authorizing a (BRD|PRD) draft$/,
      (artifact) =>
        `Revisa los bloqueos antes de autorizar un borrador del ${artifact}`,
    ],
    [/^Review \/ (BRD|PRD)$/, (artifact) => `Revisión / ${artifact}`],
    [
      /^Review (\d+) unresolved conflicts?$/,
      (count) =>
        `Revisar ${count} ${count === "1" ? "conflicto pendiente" : "conflictos pendientes"}`,
    ],
    [/^(BRD|PRD) workspace$/, (artifact) => `Espacio del ${artifact}`],
    [
      /^The (BRD|PRD) will appear here after source review and clarification\.$/,
      (artifact) =>
        `El ${artifact} aparecerá tras revisar las fuentes y las aclaraciones.`,
    ],
    [
      /^Generate the (BRD|PRD) first$/,
      (artifact) => `Genera primero el ${artifact}`,
    ],
    [
      /^(BRD|PRD) document \/ Version (.+)$/,
      (artifact, version) => `Documento ${artifact} / Versión ${version}`,
    ],
    [/^(BRD|PRD) document$/, (artifact) => `Documento ${artifact}`],
    [
      /^(BRD|PRD) section completion$/,
      (artifact) => `Secciones completas del ${artifact}`,
    ],
    [
      /^Complete (BRD|PRD) document$/,
      (artifact) => `Documento ${artifact} completo`,
    ],
    [
      /^(\d+) linked requirements?$/,
      (count) => `${count} requisitos vinculados`,
    ],
    [
      /^Acceptance criterion (\d+)$/,
      (count) => `Criterio de aceptación ${count}`,
    ],
    [
      /^Open the affected (BRD|PRD) content, implement the recommendation, and review the updated result before sign-off\.$/,
      (artifact) =>
        `Abre el contenido afectado del ${artifact}, aplica la recomendación y revisa el resultado antes de aprobar.`,
    ],
    [
      /^Download files generated from the same signed-off (BRD|PRD) version\.$/,
      (artifact) =>
        `Descarga los archivos de la misma versión aprobada del ${artifact}.`,
    ],
    [/^Download (.+)$/, (title) => `Descargar ${spanish[title] ?? title}`],
    [/^Inspect (.+)$/, (id) => `Consultar ${id}`],
    [/^Copy (.+)$/, (title) => `Copiar ${title}`],
    [/^\/ (\d+) recorded$/, (count) => `/ ${count} registrados`],
    [
      /^\/ Recorded from draft v(.+)$/,
      (version) => `/ Registrado desde el borrador v${version}`,
    ],
    [/^\/ Added (.+)$/, (timestamp) => `/ Añadida ${timestamp}`],
    [/^\/ page (\d+)$/, (page) => `/ página ${page}`],
    [
      /^Changes from v(.+) to v(.+)$/,
      (before, after) => `Cambios de v${before} a v${after}`,
    ],
    [
      /^Content added in v(.+)$/,
      (version) => `Contenido añadido en v${version}`,
    ],
    [/^Section: (.+)$/, (title) => `Sección: ${title}`],
    [
      /^Deferred pending confirmation from (.+)\.$/,
      (owner) =>
        `Aplazada hasta la confirmación de ${spanish[owner] ?? owner}.`,
    ],
    [
      /^AI fixes applied\. Review the updated (BRD|PRD)\.$/,
      (artifact) =>
        `Correcciones aplicadas. Revisa el ${artifact} actualizado.`,
    ],
    [
      /^(Run Readiness|Answer Clarification|Generate BRD|Run Review|Apply Revision|Request Human Review|Save BRD|Approve BRD|Generate Jira|Jira Dry Run|Override Blocker|Resolve Intake Blocker|Reset Demo|Start New Version|Set Document Language) (completed|failed)\.$/,
      (action, outcome) =>
        `${({ "Run Readiness": "Análisis de fuentes", "Answer Clarification": "Registro de respuesta", "Generate BRD": "Generación del BRD", "Run Review": "Revisión de calidad", "Apply Revision": "Aplicación de cambios", "Request Human Review": "Paso a revisión humana", "Save BRD": "Guardado del BRD", "Approve BRD": "Aprobación del BRD", "Generate Jira": "Generación de Jira", "Jira Dry Run": "Simulación de Jira", "Override Blocker": "Autorización de borrador", "Resolve Intake Blocker": "Resolución del bloqueo", "Reset Demo": "Restablecimiento", "Start New Version": "Inicio de nueva versión", "Set Document Language": "Configuración del idioma del documento" } as Record<string, string>)[action]}: ${outcome === "completed" ? "completado" : "no se pudo completar"}.`,
    ],

    [
      /^(\d+) findings? (?:is|are) ready to fix$/,
      (count) =>
        `${count} ${count === "1" ? "hallazgo listo" : "hallazgos listos"} para corregir`,
    ],
    [
      /^Ready to fix (\d+) findings? in one controlled pass\.$/,
      (count) =>
        `Listo para corregir ${count} ${count === "1" ? "hallazgo" : "hallazgos"} en una revisión controlada.`,
    ],
    [
      /^Apply the suggested fixes, then inspect the revised (BRD|PRD) before sign-off\.$/,
      (artifact) =>
        `Aplica las correcciones propuestas y revisa el ${artifact} actualizado antes de aprobar.`,
    ],
    [
      /^(\d+) human decisions? (?:remains|remain)$/,
      (count) =>
        `${count} ${count === "1" ? "decisión humana pendiente" : "decisiones humanas pendientes"}`,
    ],
    [/^(\d+) open findings$/, (count) => `${count} hallazgos abiertos`],
    [/^(BRD|PRD) workflow$/, (artifact) => `Flujo del ${artifact}`],
    [
      /^Open (Set up|Add sources|Ask questions|Answer & decide|Draft & review|Approve BRD)$/,
      (step) => `Abrir ${spanish[step] ?? step}`,
    ],
    [/^Page (\d+)$/, (number) => `Página ${number}`],
    [/^Extracted section (\d+)$/, (number) => `Sección extraída ${number}`],
    [/^(\d+) extracted sections$/, (number) => `${number} secciones extraídas`],
    [
      /^Turn fragmented source evidence into a traceable, review-ready (BRD|PRD) for (.+)\.$/,
      (artifact, product) =>
        `Convierte las fuentes en un ${artifact} trazable y listo para revisión para ${product}.`,
    ],
    [
      /^Upload the evidence used to build and trace this (BRD|PRD)\.$/,
      (artifact) =>
        `Añade la evidencia para redactar y trazar este ${artifact}.`,
    ],
    [
      /^Read the complete (BRD|PRD) below\. Use the section index to jump anywhere\.$/,
      (artifact) =>
        `Lee el ${artifact} completo. Usa el índice para ir a cualquier sección.`,
    ],
    [
      /^Quality checks start after the drafting agent creates the (BRD|PRD)\.$/,
      (artifact) =>
        `La revisión de calidad comienza después de generar el ${artifact}.`,
    ],
    [
      /^Generate the (BRD|PRD) before reviewing it$/,
      (artifact) => `Genera el ${artifact} antes de revisarlo`,
    ],
    [
      /^Run the required checks against this (BRD|PRD) version\.$/,
      (artifact) => `Ejecuta los controles de esta versión del ${artifact}.`,
    ],
    [/^Reviewed v(.+)$/, (version) => `Revisado v${version}`],
    [
      /^Reply as (.+)…$/,
      (persona) => `Responder como ${spanish[persona] ?? persona}…`,
    ],
    [
      /^Acting as (.+)$/,
      (persona) => `Rol actual: ${spanish[persona] ?? persona}`,
    ],
    [/^For (.+)$/, (role) => `Para ${roleLabel(role)}`],
    [/^Question (\d+)$/, (number) => `Pregunta ${number}`],
    [
      /^Open the generated (BRD|PRD)$/,
      (artifact) => `Abrir el ${artifact} generado`,
    ],
    [
      /^Generate the (BRD|PRD) with the drafting agent$/,
      (artifact) => `Generar el ${artifact} con el agente de redacción`,
    ],
    [
      /^Generate (BRD|PRD) with agent$/,
      (artifact) => `Generar ${artifact} con el agente`,
    ],
    [/^Open (BRD|PRD)$/, (artifact) => `Abrir ${artifact}`],
    [
      /^The (BRD|PRD) is available for review\.$/,
      (artifact) => `El ${artifact} está disponible para revisión.`,
    ],
    [
      /^Complete the recommended action to unlock (BRD|PRD) generation\.$/,
      (artifact) =>
        `Completa la acción recomendada para habilitar la generación del ${artifact}.`,
    ],
    [
      /^The (BRD|PRD) has named-reviewer sign-off$/,
      (artifact) => `El ${artifact} está aprobado por el revisor designado`,
    ],
    [
      /^Updating the canonical (BRD|PRD) and rerunning the Quality Guide checks\.$/,
      (artifact) =>
        `Actualizando el ${artifact} y repitiendo la revisión de calidad.`,
    ],
    [
      /^The signed-off (BRD|PRD) is complete and ready to download\.$/,
      (artifact) => `El ${artifact} aprobado está listo para descargar.`,
    ],
    [
      /^The Quality Guide gates are complete\. (BRD|PRD) approval is ready for the named reviewer\.$/,
      (artifact) =>
        `Los controles están completos. El revisor designado puede aprobar el ${artifact}.`,
    ],
    [
      /^The (BRD|PRD) not generated$/,
      (artifact) => `${artifact} aún no generado`,
    ],
    [/^(BRD|PRD) not generated$/, (artifact) => `${artifact} aún no generado`],
    [/^(BRD|PRD) sections$/, (artifact) => `Secciones del ${artifact}`],
    [
      /^(BRD|PRD) versions and changes$/,
      (artifact) => `Versiones y cambios del ${artifact}`,
    ],
  ];
  for (const [pattern, format] of patterns) {
    const match = pattern.exec(text.trim());
    if (match) return text.replace(text.trim(), format(...match.slice(1)));
  }
  return text;
}
