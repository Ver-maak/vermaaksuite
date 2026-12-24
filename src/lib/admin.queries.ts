import { queryOptions } from "@tanstack/react-query";
import { getMySupportRequests, getStaffStatus, getWorkspaceNotices } from "./admin.functions";

export const staffStatusOptions = queryOptions({ queryKey: ["staff-status"], queryFn: () => getStaffStatus(), staleTime: 15_000 });
export const noticesOptions = (organisationId: string) =>
  queryOptions({ queryKey: ["notices", organisationId], queryFn: () => getWorkspaceNotices({ data: organisationId ? { organisationId } : {} }), staleTime: 60_000 });
export const myRequestsOptions = queryOptions({ queryKey: ["support", "mine"], queryFn: () => getMySupportRequests(), staleTime: 10_000 });
