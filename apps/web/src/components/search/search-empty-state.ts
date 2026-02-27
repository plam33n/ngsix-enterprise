export interface SearchEmptyStateModel {
  title: string;
  message: string;
  troubleshooting: string[];
  resetActionLabel: "Reset filters";
}

export function createSearchEmptyStateModel(input: {
  hasQuery: boolean;
  hasFilters: boolean;
}): SearchEmptyStateModel {
  if (!input.hasQuery && !input.hasFilters) {
    return {
      title: "No events found",
      message: "Run a search query or add filters to inspect tenant-scoped events.",
      troubleshooting: [
        "Confirm the selected tenant has ingested data in the selected time range.",
        "Expand time range if data may be older than the current window.",
      ],
      resetActionLabel: "Reset filters",
    };
  }

  return {
    title: "No events match current filters",
    message: "Try broadening your query or clear restrictive filters.",
    troubleshooting: [
      "Remove one or more filter chips and run search again.",
      "Verify query syntax and field names when using Lucene/KQL tokens.",
    ],
    resetActionLabel: "Reset filters",
  };
}
