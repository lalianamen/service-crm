import { getAuth } from "@/server/auth";

/** Google sends the person back here. The library checks that this visit was started by this browser. */
export const GET = (request: Request) => getAuth().handler(request);
