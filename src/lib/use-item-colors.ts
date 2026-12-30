import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api-client";
import { itemColor, setColor, type ColorKind, type ItemColors } from "@/lib/item-colors";

const key = ["item-colors"] as const;
const none: Record<string, string> = {};

export function useItemColors(kind: ColorKind) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: key, queryFn: () => api<ItemColors>("/api/colors"), staleTime: 30_000 });
  const picked = q.data?.[kind] ?? none;
  const save = useMutation({
    mutationFn: (v: { id: string; color: string | null }) =>
      api<ItemColors>("/api/colors", { method: "PUT", body: { kind, ...v } }),
    // Show the new colour at once; put the old one back if it could not be saved.
    onMutate: async ({ id, color }) => {
      await qc.cancelQueries({ queryKey: key });
      const before = qc.getQueryData<ItemColors>(key);
      qc.setQueryData<ItemColors>(key, setColor({ pages: before?.pages ?? {}, maps: before?.maps ?? {} }, kind, id, color));
      return { before };
    },
    onError: (_e, _v, context) => {
      qc.setQueryData(key, context?.before);
      toast.error("Couldn't save the colour");
    },
  });
  return {
    picked,
    colorOf: (id: string, parentOf?: Map<string, string | null>) => itemColor(id, picked, parentOf),
    pick: (id: string, color: string | null) => save.mutate({ id, color }),
  };
}
