"use client";
import { OperationMessage } from "@/components/OperationMessage";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useInterfaceText } from "@/components/InterfaceLanguage";
import { voiceInputEnabled } from "@/lib/product-scope";

interface SpeechResult {
  isFinal: boolean;
  0?: { transcript: string };
}
interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<SpeechResult> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
interface SpeechWindow extends Window {
  SpeechRecognition?: new () => SpeechRecognitionInstance;
  webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
}

const subscribeToBrowser = () => () => {};
const browserSpeechAvailable = () => {
  const browser = window as SpeechWindow;
  return Boolean(browser.SpeechRecognition ?? browser.webkitSpeechRecognition);
};

type VoiceInputProps = {
  disabled?: boolean;
  onConfirm: (transcript: string) => void;
};

export function VoiceInput(props: VoiceInputProps) {
  if (!voiceInputEnabled) return null;
  return <BrowserVoiceInput {...props} />;
}

function BrowserVoiceInput({ disabled = false, onConfirm }: VoiceInputProps) {
  const ui = useInterfaceText();
  const recognition = useRef<SpeechRecognitionInstance | null>(null);
  const available = useSyncExternalStore(
    subscribeToBrowser,
    browserSpeechAvailable,
    () => null,
  );
  const [listening, setListening] = useState(false);
  const [language, setLanguage] = useState("en-US");
  const [transcript, setTranscript] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (recognition.current) {
        recognition.current.onresult = null;
        recognition.current.onerror = null;
        recognition.current.onend = null;
        recognition.current.abort();
      }
    };
  }, []);

  function start() {
    const browser = window as SpeechWindow;
    const SpeechRecognition =
      browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
    if (!SpeechRecognition) return;
    recognition.current?.abort();
    const session = new SpeechRecognition();
    recognition.current = session;
    session.lang = language;
    session.continuous = false;
    session.interimResults = false;
    session.onresult = (event) => {
      if (recognition.current !== session) return;
      const text = Array.from(event.results)
        .filter((result) => result.isFinal)
        .map((result) => result[0]?.transcript ?? "")
        .join(" ")
        .trim();
      if (text)
        setTranscript((previous) =>
          [previous, text].filter(Boolean).join(" ").slice(0, 4000),
        );
    };
    session.onerror = (event) => {
      if (recognition.current !== session) return;
      setError(
        event.error === "not-allowed"
          ? "Microphone access was declined. You can type your response below."
          : "Speech could not be captured. Try again or type your response.",
      );
      setListening(false);
    };
    session.onend = () => {
      if (recognition.current === session) setListening(false);
    };
    setError(null);
    try {
      session.start();
      setListening(true);
    } catch {
      setError("Voice input could not start. You can continue by typing.");
    }
  }

  return (
    <details className="voice-input">
      <summary>{ui("Use voice input")}</summary>
      {available === false ? (
        <p role="status">
          {ui(
            "Voice input is unavailable in this browser. Type your response in the text field.",
          )}
        </p>
      ) : (
        <>
          <p>
            {ui(
              "Your browser requests microphone access and uses its speech service to transcribe. Review the transcript before using it.",
            )}
          </p>
          <div className="voice-input__controls">
            <label>
              {ui("Speech language")}
              <select
                value={language}
                disabled={listening || disabled}
                onChange={(event) => setLanguage(event.target.value)}
              >
                <option value="en-US">{ui("English")}</option>
                <option value="es-MX">{ui("Español")}</option>
              </select>
            </label>
            <button
              className="button"
              type="button"
              disabled={disabled || available === null}
              onClick={listening ? () => recognition.current?.stop() : start}
            >
              {ui(listening ? "Stop recording" : "Start recording")}
            </button>
          </div>
          {listening ? <p role="status">{ui("Listening…")}</p> : null}
          {error ? (
            <p role="alert">
              <OperationMessage message={error} />
            </p>
          ) : null}
          {transcript ? (
            <div className="voice-input__review">
              <label>
                {ui("Review voice transcript")}
                <textarea
                  rows={3}
                  maxLength={4000}
                  value={transcript}
                  onChange={(event) => setTranscript(event.target.value)}
                />
              </label>
              <button
                className="button button--primary"
                type="button"
                disabled={disabled || listening || !transcript.trim()}
                onClick={() => {
                  onConfirm(transcript.trim());
                  setTranscript("");
                }}
              >
                {ui("Use reviewed transcript")}
              </button>
              <button
                className="button button--quiet"
                type="button"
                disabled={listening}
                onClick={() => setTranscript("")}
              >
                {ui("Discard transcript")}
              </button>
            </div>
          ) : null}
        </>
      )}
    </details>
  );
}
