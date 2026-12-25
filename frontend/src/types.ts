import type { QueryResponse } from "./api";

export type DrawerTab = "data" | "definitions" | "methodology";

export type ChatMessage =
  | { id: string; role: "user"; text: string; timestamp: number }
  | {
      id: string;
      role: "assistant";
      result: Extract<QueryResponse, { status: "ok" }>;
      view: "chart" | "table";
      question: string;
      timestamp: number;
    }
  | {
      id: string;
      role: "assistant-refusal";
      reason: string;
      question: string;
      timestamp: number;
    }
  | {
      id: string;
      role: "assistant-error";
      text: string;
      retryQuestion: string;
      retryAfterSeconds?: number;
      timestamp: number;
    };
