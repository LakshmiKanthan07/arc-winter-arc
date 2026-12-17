import * as db from '../_lib/db'
import { makeSessionsHandler } from './sessions'

export const handler = makeSessionsHandler(db)
