import * as db from '../_lib/db'
import { makeProfileHandler } from './profile'

export const handler = makeProfileHandler(db)
