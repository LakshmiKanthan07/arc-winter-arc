import * as db from '../_lib/db'
import { makeCheckInsHandler } from './checkins'

export const handler = makeCheckInsHandler({ repo: db, newId: db.newDatedId })
