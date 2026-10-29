"use client";
import {
  useInterfaceLanguage,
  useInterfaceText,
} from "@/components/InterfaceLanguage";
import { operationMessage } from "@/lib/ux/operation-message";

export function OperationMessage({ message }: { message: string }) {
  const { language } = useInterfaceLanguage();
  const ui = useInterfaceText();
  const presentation = operationMessage(language, message);
  return (
    <span className="operation-message">
      <span>{presentation.summary}</span>
      {presentation.original ? (
        <details>
          <summary>{ui("Original diagnostic details")}</summary>
          <span>{presentation.original}</span>
        </details>
      ) : null}
    </span>
  );
}
