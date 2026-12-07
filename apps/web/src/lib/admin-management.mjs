export function normalizeAdminSearch(value) {
  return String(value ?? "")
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, 120);
}

export function paginateItems(items, page, pageSize = 25) {
  const safePage = Number.isInteger(page) && page > 0 ? page : 0;
  const safePageSize = Number.isInteger(pageSize) && pageSize > 0 ? pageSize : 25;
  const start = safePage * safePageSize;
  return items.slice(start, start + safePageSize);
}

export function formatAdminStatus(status) {
  const labels = {
    active: "Active",
    suspended: "Suspended",
    pending: "Pending",
    verified: "Verified",
    rejected: "Rejected",
    draft: "Draft",
    published: "Published",
    closed: "Closed",
    completed: "Completed",
    terminated: "Terminated",
  };
  return labels[String(status)] ?? String(status);
}
