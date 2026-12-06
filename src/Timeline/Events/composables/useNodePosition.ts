import { useCollapseStore } from "@/Timeline/collapseStore";
import type { Path } from "@markwhen/parser";
import type { MaybeRef } from "@vueuse/core";
import { computed, unref } from "vue";
import { useNodeStore } from "../../useNodeStore";

export const eventRowHeight = 30;
export const nodeTop = (numAbove: number) => 100 + numAbove * eventRowHeight;

export const useNodePosition = (path: MaybeRef<Path>) => {
  const collapseStore = useCollapseStore();
  const nodeStore = useNodeStore();

  const collapsedParent = computed(() =>
    collapseStore.isCollapsedChildOf(unref(path))
  );

  const isCollapsed = computed(() => !!collapsedParent.value);

  const top = computed(() => {
    const numAbove = nodeStore.predecessorMap.get(
      collapsedParent.value
        ? collapsedParent.value.join(",")
        : unref(path).join(",")
    )!;

    return nodeTop(numAbove);
  });

  return { top, isCollapsed };
};
