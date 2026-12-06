<script setup lang="ts">
import { defaultSourceName, type Sourced } from "@/Markwhen/useLpc";
import {
  EVENT_ID_REGEX,
  RELATIVE_TIME_REGEX,
  isEvent,
  toDateRange,
  type Event,
} from "@markwhen/parser";
import { computed, useId } from "vue";
import { useCollapseStore } from "../collapseStore";
import { useTimelineStore } from "../timelineStore";
import { useNodeStore, type PathAndEventy } from "../useNodeStore";
import { eventRowHeight, nodeTop } from "./composables/useNodePosition";

const nodeStore = useNodeStore();
const timelineStore = useTimelineStore();
const collapseStore = useCollapseStore();
const arrowId = useId();

const relativeStart = new RegExp(`^${RELATIVE_TIME_REGEX.source}`);
const sourceClearance = 6;
const targetClearance = 10;

const dependencies = computed(() => {
  const byOriginalPath = new Map<string, PathAndEventy>();
  const byId = new Map<string, PathAndEventy>();

  for (const { path, eventy } of nodeStore.nodeArray) {
    if (!isEvent(eventy)) continue;
    const { source, originalPath } = eventy as Sourced<Event>;
    // Imported events use merged paths. Relative references use document paths.
    if (source && source !== defaultSourceName) continue;
    const node = { path, eventy };
    byOriginalPath.set((originalPath ?? path).join(","), node);
    if (eventy.id) byId.set(eventy.id, node);
  }

  const links = new Map<string, { from: PathAndEventy; to: PathAndEventy }>();
  const addLink = (from: PathAndEventy, to: PathAndEventy) => {
    links.set(`${from.path.join(",")}:${to.path.join(",")}`, { from, to });
  };

  for (const node of byOriginalPath.values()) {
    const { dateRangeIso, firstLine, fromRelativeTo, toRelativeTo } = node.eventy;
    if (!fromRelativeTo && !toRelativeTo) continue;

    // Resolve named references by ID so an unresolved ID cannot link to the
    // previous event that the parser used as a fallback for the date.
    const datePart = firstLine.datePart ?? "";
    const startText = relativeStart.exec(datePart)?.[0] ?? "";
    const startId = EVENT_ID_REGEX.exec(startText)?.[1];
    if (fromRelativeTo) {
      const predecessor = startId
        ? byId.get(startId)
        : byOriginalPath.get(fromRelativeTo.path.join(","));
      if (predecessor && predecessor !== node) {
        const finish = Date.parse(predecessor.eventy.dateRangeIso.toDateTimeIso);
        if (
          Date.parse(fromRelativeTo.dt) === finish &&
          Date.parse(dateRangeIso.fromDateTimeIso) >= finish
        ) {
          addLink(predecessor, node);
        }
      }
    }

    if (toRelativeTo) {
      const endId =
        EVENT_ID_REGEX.exec(datePart.slice(startText.length))?.[1] ??
        (fromRelativeTo ? undefined : startId);
      const successor = endId
        ? byId.get(endId)
        : byOriginalPath.get(toRelativeTo.path.join(","));
      if (!successor || successor === node) continue;
      const start = Date.parse(successor.eventy.dateRangeIso.fromDateTimeIso);
      if (
        Date.parse(toRelativeTo.dt) === start &&
        Date.parse(dateRangeIso.toDateTimeIso) <= start
      ) {
        addLink(node, successor);
      }
    }
  }

  return links;
});

const viewport = computed(() => timelineStore.pageSettings.viewport);

const paths = computed(() => {
  const { left, top, width, height } = viewport.value;
  const result: { key: string; d: string }[] = [];

  for (const [key, { from, to }] of dependencies.value) {
    const fromKey = from.path.join(",");
    const toKey = to.path.join(",");
    if (
      collapseStore.isCollapsedChild(fromKey) ||
      collapseStore.isCollapsedChild(toKey)
    ) {
      continue;
    }

    const rowCenter = eventRowHeight / 2;
    const y1 = nodeTop(nodeStore.predecessorMap.get(fromKey)!) + rowCenter;
    const y2 = nodeTop(nodeStore.predecessorMap.get(toKey)!) + rowCenter;
    if (Math.max(y1, y2) < top || Math.min(y1, y2) > top + height) continue;

    const fromBar = timelineStore.eventBarDimensions(
      toDateRange(from.eventy.dateRangeIso)
    );
    const toBar = timelineStore.eventBarDimensions(
      toDateRange(to.eventy.dateRangeIso)
    );
    const x1 = fromBar.left + fromBar.width;
    const x2 = toBar.left;
    const bendX = x1 + sourceClearance;
    const entryX = x2 - targetClearance;
    if (Math.max(bendX, x2) < left || Math.min(x1, entryX) > left + width) continue;

    // When bars abut or overlap at this zoom level, route between the rows.
    const betweenRows = y2 - Math.sign(y2 - y1) * rowCenter;
    const d =
      entryX >= bendX
        ? `M ${x1} ${y1} H ${bendX} V ${y2} H ${x2}`
        : `M ${x1} ${y1} H ${bendX} V ${betweenRows} H ${entryX} V ${y2} H ${x2}`;
    result.push({ key, d });
  }

  return result;
});
</script>

<template>
  <svg
    v-if="paths.length && viewport.width && viewport.height"
    aria-hidden="true"
    class="absolute pointer-events-none text-zinc-600 dark:text-zinc-300"
    :style="{ left: `${viewport.left}px`, top: `${viewport.top}px` }"
    :width="viewport.width"
    :height="viewport.height"
    :viewBox="`${viewport.left} ${viewport.top} ${viewport.width} ${viewport.height}`"
  >
    <defs>
      <marker
        :id="arrowId"
        viewBox="0 0 7 7"
        refX="7"
        refY="3.5"
        markerWidth="7"
        markerHeight="7"
        markerUnits="userSpaceOnUse"
        orient="auto"
      >
        <path d="M 0 0 L 7 3.5 L 0 7 Z" fill="currentColor" />
      </marker>
    </defs>
    <path
      v-for="{ key, d } in paths"
      :key="key"
      :d="d"
      :marker-end="`url(#${arrowId})`"
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linejoin="round"
    />
  </svg>
</template>
