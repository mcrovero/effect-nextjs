/**
 * @since 0.5.0
 */
import { Effect, Option } from "effect"
import * as Context_ from "effect/Context"
import * as Layer from "effect/Layer"
import * as ManagedRuntime from "effect/ManagedRuntime"
import type { Pipeable } from "effect/Pipeable"
import { pipeArguments } from "effect/Pipeable"
import type * as Schema from "effect/Schema"
import type * as AST from "effect/SchemaAST"
import { executeWithRuntime } from "./internal/executor.js"
import { createMiddlewareChain } from "./internal/middleware-chain.js"
import type * as NextMiddleware from "./NextMiddleware.js"

/**
 * @since 0.5.0
 * @category constants
 */
const NextSymbolKey = "@mcrovero/effect-nextjs/Next"

/**
 * @since 0.5.0
 * @category type ids
 */
export const TypeId: unique symbol = Symbol.for(NextSymbolKey)

/**
 * @since 0.5.0
 * @category type ids
 */
export type TypeId = typeof TypeId

interface Any extends Pipeable {
  readonly [TypeId]: TypeId
  readonly _tag: string
  readonly key: string
}

interface AnyWithProps {
  readonly [TypeId]: TypeId
  readonly _tag: string
  readonly key: string
  readonly middlewares: ReadonlyArray<NextMiddleware.TagClassAnyWithProps>
  readonly runtime?: ManagedRuntime.ManagedRuntime<any, any>
}

/**
 * Extracts the provided environment from a `Layer`.
 */
type LayerSuccess<L> = L extends Layer.Layer<infer ROut, any, any> ? ROut : never

/**
 * Extracts the string name of a middleware identifier when it is a non-empty literal.
 */
type MiddlewareName<Id> = Id extends { readonly Id: infer Name extends string }
  ? (string extends Name ? never : "" extends Name ? never : Name)
  : never

type GenericMissingMiddlewareError =
  "Missing middleware implementation - provide its Layer in Next.make or Next.makeWithRuntime"

/**
 * Human-readable type error emitted when a middleware tag is missing from `L`.
 */
type MissingMiddlewareError<Id> = 0 extends (1 & Id) ? never
  : [Id] extends [never] ? GenericMissingMiddlewareError
  : Id extends any ? [MiddlewareName<Id>] extends [never] ? GenericMissingMiddlewareError
    : `Missing implementation for middleware ${MiddlewareName<
      Id
    >} - provide its Layer in Next.make or Next.makeWithRuntime`
  : never

/**
 * @since 0.5.0
 * @category models
 */
export interface Next<
  in out Tag extends string,
  out L extends Layer.Layer<any, any, any> | undefined,
  out Middleware extends NextMiddleware.TagClassAny = never
> extends Pipeable {
  new(_: never): object

  readonly [TypeId]: TypeId
  readonly _tag: Tag
  readonly key: string
  readonly middlewares: ReadonlyArray<Middleware>
  readonly runtime?: ManagedRuntime.ManagedRuntime<any, any>
  readonly paramsSchema?: AnySchema
  readonly searchParamsSchema?: AnySchema

  /**
   * Adds a middleware tag to this handler. The middleware must be satisfied by
   * the environment provided by `L`.
   */
  middleware<M extends NextMiddleware.TagClassAny>(
    middleware: Context_.Tag.Identifier<M> extends LayerSuccess<L> ? M
      : MissingMiddlewareError<Exclude<Context_.Tag.Identifier<M>, LayerSuccess<L>>>
  ): Next<Tag, L, Middleware | M>

  /**
   * Finalizes the handler by supplying an Effect-based implementation and
   * returns an async function compatible with Next.js.
   */
  build<
    A extends Array<any>,
    O
  >(
    handler: BuildHandler<Next<Tag, L, Middleware>, A, O>
  ): (
    ...args: A
  ) => Promise<
    ReturnType<BuildHandler<Next<Tag, L, Middleware>, A, O>> extends Effect.Effect<infer _A, any, any> ?
      _A | WrappedReturns<Middleware> :
      never
  >
}

const Proto = {
  [TypeId]: TypeId,
  pipe() {
    return pipeArguments(this, arguments)
  },
  middleware(this: AnyWithProps, middleware: NextMiddleware.TagClassAny) {
    if (this.runtime) {
      return makeProto({
        _tag: this._tag,
        runtime: this.runtime,
        middlewares: [...this.middlewares, middleware]
      } as any)
    }
    return makeProto({
      _tag: this._tag,
      middlewares: [...this.middlewares, middleware]
    } as any)
  },
  build<
    A extends Array<any>,
    O
  >(
    this: AnyWithProps,
    handler: (
      ...args: A
    ) => Effect.Effect<O, any, any>
  ) {
    const runtime = this.runtime
    return async (...args: A) => {
      const middlewares = this.middlewares

      const program = Effect.gen(function*() {
        const context = yield* Effect.context<never>()

        let handlerEffect = handler(...args)

        if (middlewares.length > 0) {
          const tags = middlewares
          handlerEffect = createMiddlewareChain(
            tags,
            (tag) => Context_.unsafeGet(context, tag),
            handlerEffect,
            { props: args }
          )
        }
        return yield* handlerEffect
      })
      if (runtime) {
        return executeWithRuntime(runtime, program as Effect.Effect<any, any, never>)
      }
      return executeWithRuntime(undefined, program as Effect.Effect<any, any, never>)
    }
  }
}

const makeProto = <
  const Tag extends string,
  const L extends Layer.Layer<any, any, any> | undefined,
  Middleware extends NextMiddleware.TagClassAny
>(options: {
  readonly _tag: Tag
  readonly runtime?: ManagedRuntime.ManagedRuntime<any, any>
  readonly middlewares: ReadonlyArray<Middleware>
  readonly paramsSchema?: AnySchema
  readonly searchParamsSchema?: AnySchema
}): Next<Tag, L, Middleware> => {
  function Next() {}
  Object.setPrototypeOf(Next, Proto)
  Object.assign(Next, options)
  Next.key = `${NextSymbolKey}/${options._tag}`
  return Next as any
}

/**
 * @since 0.5.0
 * @category constructors
 */
export function make<
  const Tag extends string,
  const R,
  const E
>(
  tag: Tag,
  layer: Layer.Layer<R, E, never>
): Next<Tag, Layer.Layer<R, E, never>> {
  const runtime = ManagedRuntime.make(
    // We disable the unhandled error log level to clutter the console with 404, redirect, notFound, etc.
    Layer.mergeAll(layer, Layer.setUnhandledErrorLogLevel(Option.none()))
  )

  return makeProto({
    _tag: tag as any,
    runtime,
    middlewares: [] as Array<never>
  })
}

/**
 * @since 0.5.0
 * @category constructors
 */
export function makeWithRuntime<
  const Tag extends string,
  R,
  E
>(
  tag: Tag,
  runtime: ManagedRuntime.ManagedRuntime<R, E>
): Next<Tag, Layer.Layer<R, E, never>> {
  return makeProto({
    _tag: tag as any,
    runtime,
    middlewares: [] as Array<never>
  })
}

/**
 * Computes the environment required by a `Next` handler: the environment
 * provided by its `Layer` plus any environments declared by middleware tags.
 */
type ExtractProvides<R extends Any> = R extends Next<
  infer _Tag,
  infer _Layer,
  infer _Middleware
> ?
    | LayerSuccess<_Layer>
    | (_Middleware extends { readonly provides: Context_.Tag<infer _I, any> } ? _I : never)
  : never

/**
 * Signature of the effectful handler accepted by `build`.
 */
type BuildHandler<P extends Any, A extends Array<any>, O> = P extends
  Next<infer _Tag, infer _Layer, infer _Middleware> ? (
    ...args: A
  ) => Effect.Effect<O, CatchesFromMiddleware<_Middleware>, ExtractProvides<P>> :
  never

/**
 * Computes the wrapped return type produced by middleware implementing the
 * `wrap` protocol. When no wrapper is present, yields `never`.
 */
type WrappedReturns<M> = M extends { readonly wrap: true }
  ? Schema.Schema.Type<M extends { readonly returns: infer S } ? S : typeof Schema.Never>
  : never

/** Extracts the union of error types that middleware can catch. */
type CatchesFromMiddleware<M> = M extends { readonly catches: Schema.Schema<infer A, any, any> } ? A : never

interface AnySchema extends Pipeable {
  readonly [Schema.TypeId]: any
  readonly Type: any
  readonly Encoded: any
  readonly Context: any
  readonly make?: (params: any, ...rest: ReadonlyArray<any>) => any
  readonly ast: AST.AST
}
