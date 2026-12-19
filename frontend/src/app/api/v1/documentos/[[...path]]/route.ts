import { documentosRoute } from '@/server/cloud/documentos';
import { cloudPort, database, transaction } from '@/server/cloud/auth-port';
import { config } from '@/server/cloud/config';
const handle=documentosRoute({auth:cloudPort,config:()=>config().auth,db:database,transaction});
export const GET=handle;
export const POST=handle;
export const DELETE=handle;
