import type { DataType } from "@huggingface/transformers";
import { config } from "../config.js";

const VALID_DTYPES: readonly DataType[] = [
  "auto",
  "fp32",
  "fp16",
  "q8",
  "int8",
  "uint8",
  "q4",
  "bnb4",
  "q4f16",
  "q2",
  "q2f16",
  "q1",
  "q1f16",
];

export function resolveDtype(): DataType {
  if ((VALID_DTYPES as string[]).includes(config.embeddingDtype)) {
    return config.embeddingDtype as DataType;
  }
  throw new Error(`Invalid EMBEDDING_DTYPE "${config.embeddingDtype}". Expected one of: ${VALID_DTYPES.join(", ")}`);
}
