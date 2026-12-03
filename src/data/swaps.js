// Helpers shared by the worker and manager swap views

export const OPEN_SWAP = ["proposed", "accepted", "confirmed", "active"];
export const CLOSED_SWAP = ["completed", "declined", "rejected", "cancelled"];

/** Which side of the swap ("a" = proposer, "b" = receiver) a worker or manager is on. */
export const sideOf = (swap, userId) =>
  swap.a.workerId === userId || swap.a.managerId === userId ? "a" : "b";
export const otherSide = (side) => (side === "a" ? "b" : "a");

export const SWAP_STATUS_LABEL = {
  proposed:  "Proposed",
  accepted:  "Waiting for managers",
  confirmed: "Confirmed",
  active:    "In progress",
  completed: "Completed",
  declined:  "Declined",
  rejected:  "Rejected by a manager",
  cancelled: "Cancelled",
};

/** Progress steps for the timeline: each one is done / current / todo. */
export function swapSteps(swap) {
  const order = ["proposed", "accepted", "confirmed", "active", "completed"];
  // where the swap got to before a terminal state (declined/rejected/cancelled)
  const reached = order.includes(swap.status)
    ? order.indexOf(swap.status)
    : Math.max(0, ...(swap.history || []).map(h => order.indexOf(h.status)));
  const failed = CLOSED_SWAP.includes(swap.status) && swap.status !== "completed";

  const steps = [
    { key: "proposed",  label: "Proposed" },
    { key: "accepted",  label: "Both workers agree" },
    { key: "confirmed", label: "Both managers approve" },
    { key: "active",    label: "Swap started" },
    { key: "completed", label: "Completed" },
  ];
  return steps.map((s, i) => ({
    ...s,
    state: i <= reached ? "done" : i === reached + 1 ? (failed ? "failed" : "current") : "todo",
  }));
}

/**
 * Plain-language "what happens next" for one swap, from the viewer's point of view.
 * `yourTurn` marks the cases where the viewer is the one who has to act.
 */
export function swapNextStep(swap, me, viewer) {
  const mine = sideOf(swap, me);
  const theirs = otherSide(mine);
  const partner = swap[theirs].worker?.name?.split(" ")[0] || "the other worker";
  const pendingVenues = ["a", "b"].filter(k => swap[k].approval === null).map(k => swap[k].venueName);
  const isManager = viewer === "manager";

  switch (swap.status) {
    case "proposed":
      if (isManager) return null;
      return mine === "b"
        ? { yourTurn: true, text: `Your turn: accept or decline ${partner}'s proposal.` }
        : { yourTurn: false, text: `Waiting for ${partner} to answer your proposal.` };
    case "accepted":
      if (isManager && swap[mine].approval === null) {
        return { yourTurn: true, text: `Your turn: review ${partner} and approve or reject. Nothing changes until both venues say yes.` };
      }
      return { yourTurn: false, text: `Both workers agreed. Waiting for ${pendingVenues.join(" and ") || "the managers"} to approve.` };
    case "confirmed":
      return isManager
        ? { yourTurn: true, text: "Both venues approved. On move day, mark the swap as started — your team updates automatically." }
        : { yourTurn: false, text: "Both managers approved! Agree the move date with your partner; your manager marks the swap as started that day." };
    case "active":
      return isManager
        ? { yourTurn: true, text: "Swap in progress. Mark it completed when it ends." }
        : { yourTurn: false, text: "Swap in progress — enjoy your new city! Your manager marks it completed at the end." };
    default:
      return null;
  }
}

export const formatDay = (d) =>
  d ? new Date(d).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" }) : "";
