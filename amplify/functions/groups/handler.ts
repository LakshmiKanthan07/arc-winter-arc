import * as db from '../_lib/db'
import { makeGroupsHandler } from './groups'

export const handler = makeGroupsHandler(db)
