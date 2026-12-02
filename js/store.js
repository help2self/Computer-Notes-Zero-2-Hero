const STORE_KEY = "cn_modern_v1";

export const state = {
  chId: "ch01",
  secIdx: 0,
  done: {},
  bookmarks: {},
  notes: {},
  quizAnswers: {},
  quizCorrectMap: {},
  view: "practice",
  filter: "all",
  search: "",
  modeFilter: "qa",
  focusItem: null,
  theme: "light",
  fontSize: 16
};

export function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) || "null");
    if (saved && typeof saved === "object") {
      Object.assign(state, saved);
    } else {
      const v2 = JSON.parse(localStorage.getItem("cn_smart_v2") || "null");
      if (v2 && typeof v2 === "object") {
        state.done = v2.done || {};
        state.bookmarks = v2.bookmarks || {};
        state.notes = v2.notes || {};
        state.quizAnswers = v2.quizAnswers || {};
      }
    }
  } catch (e) {}
}

export function saveState() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(state));
  } catch (e) {}
}
