import { channelStatus, handleNotify } from "../../../lib/notify";

export const dynamic = "force-dynamic";
export const GET = () => channelStatus();
export const POST = (request: Request) => handleNotify(request);
