// Thin HTTP layer for API Gateway HTTP API (payload v2) + JWT authoriser.
import type { z } from 'zod'

/** The subset of APIGatewayProxyEventV2WithJWTAuthorizer we read. */
export interface HttpEvent {
  routeKey: string
  body?: string
  isBase64Encoded?: boolean
  pathParameters?: Record<string, string | undefined>
  queryStringParameters?: Record<string, string | undefined>
  requestContext: { authorizer?: { jwt?: { claims?: Record<string, unknown> } } }
}

export interface HttpResult {
  statusCode: number
  headers?: Record<string, string>
  body?: string
}

export class HttpError extends Error {
  readonly status: number
  readonly code: string
  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

export const json = (statusCode: number, data: unknown): HttpResult => ({
  statusCode,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(data),
})

const errorResult = (status: number, code: string, message: string) =>
  json(status, { error: { code, message } })

export interface RouteContext {
  userId: string
  event: HttpEvent
}
export type Route = (ctx: RouteContext) => Promise<HttpResult>

/** One Lambda per route group: dispatch on routeKey ("PUT /profile"). userId comes only from the JWT `sub`. */
export const router =
  (routes: Record<string, Route>) =>
  async (event: HttpEvent): Promise<HttpResult> => {
    const sub = event.requestContext.authorizer?.jwt?.claims?.sub
    if (typeof sub !== 'string' || sub === '')
      return errorResult(401, 'unauthorized', 'Sign in required')
    const route = routes[event.routeKey]
    if (!route) return errorResult(404, 'route_not_found', 'Route not found')
    try {
      return await route({ userId: sub, event })
    } catch (err) {
      if (err instanceof HttpError) return errorResult(err.status, err.code, err.message)
      // No PII, no body, no stack in logs or responses.
      console.error('unhandled_error', {
        routeKey: event.routeKey,
        name: err instanceof Error ? err.name : 'unknown',
      })
      return errorResult(500, 'internal_error', 'Something went wrong')
    }
  }

const firstIssue = (error: z.ZodError): string => {
  const issue = error.issues[0]
  if (!issue) return 'Invalid input'
  const path = issue.path.join('.')
  return path ? `${path}: ${issue.message}` : issue.message
}

export const validate = <S extends z.ZodType>(schema: S, value: unknown): z.output<S> => {
  const result = schema.safeParse(value)
  if (!result.success) throw new HttpError(400, 'validation_failed', firstIssue(result.error))
  return result.data
}

export const parseBody = <S extends z.ZodType>(event: HttpEvent, schema: S): z.output<S> => {
  const raw =
    event.isBase64Encoded && event.body
      ? Buffer.from(event.body, 'base64').toString('utf8')
      : event.body
  let data: unknown
  try {
    data = JSON.parse(raw ?? '')
  } catch {
    throw new HttpError(400, 'invalid_json', 'Body must be valid JSON')
  }
  return validate(schema, data)
}

export const noContent = (): HttpResult => ({ statusCode: 204 })

export const notFound = () => new HttpError(404, 'not_found', 'Not found')
export const profileRequired = () =>
  new HttpError(409, 'profile_required', 'Create your profile first')
