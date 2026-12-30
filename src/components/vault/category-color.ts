import { autoColor, PALETTE } from "@/lib/item-colors";
import { DOCUMENT_PRESET_CATEGORIES } from "./DocumentDialog";

/** Each document category keeps its own colour. */
export function categoryColor(category: string): string {
  const at = (DOCUMENT_PRESET_CATEGORIES as readonly string[]).indexOf(category);
  return at >= 0 ? PALETTE[at % PALETTE.length]!.key : autoColor(category);
}
