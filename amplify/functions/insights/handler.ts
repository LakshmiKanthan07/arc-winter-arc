import * as db from '../_lib/db'
import { makeInsightsHandler } from './insights'

export const handler = makeInsightsHandler(db, db.newDatedId)
