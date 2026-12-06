import { cache } from "react";
import { createClient } from "./server";
import { readSessionUser } from "./session-user";

export { hasFeature, hasAnyFeature, type Feature, type SessionProfile } from "./session-user";

export const getSessionUser = cache(async () => readSessionUser(await createClient()));
