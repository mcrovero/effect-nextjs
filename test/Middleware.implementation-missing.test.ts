import { assert, describe, it } from "@effect/vitest"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as ManagedRuntime from "effect/ManagedRuntime"
import * as Schema from "effect/Schema"
import * as Next from "../src/Next.js"
import * as NextMiddleware from "../src/NextMiddleware.js"

type Equals<X, Y> = (<T>() => T extends X ? 1 : 2) extends (<T>() => T extends Y ? 1 : 2) ? true : false

const assertType = <_T extends true>() => {}

describe("Middleware implementation missing", () => {
  it.effect("reports a descriptive type error instead of never when middleware implementation is missing", () =>
    Effect.gen(function*() {
      class CurrentUser extends Context.Tag("CurrentUser")<CurrentUser, { id: string; name: string }>() {}
      class Other extends Context.Tag("Other")<Other, { id: string }>() {}

      class AuthMiddleware extends NextMiddleware.Tag<AuthMiddleware>()(
        "AuthMiddleware",
        { provides: CurrentUser, failure: Schema.String }
      ) {}
      class OtherMiddleware extends NextMiddleware.Tag<OtherMiddleware>()(
        "OtherMiddleware",
        { provides: Other, failure: Schema.String }
      ) {}
      class DynamicMiddleware extends NextMiddleware.Tag<DynamicMiddleware>()(
        "DynamicMiddleware" as string,
        { failure: Schema.String }
      ) {}

      const AuthLive: Layer.Layer<AuthMiddleware> = Layer.succeed(
        AuthMiddleware,
        AuthMiddleware.of(() => Effect.succeed({ id: "1", name: "Ada" }))
      )
      const OtherLive: Layer.Layer<OtherMiddleware> = Layer.succeed(
        OtherMiddleware,
        OtherMiddleware.of(() => Effect.succeed({ id: "2" }))
      )

      const emptyPage = Next.make("Base", Layer.empty)
      const otherOnlyPage = Next.make("OtherOnly", OtherLive)
      const authOnlyPage = Next.make("AuthOnly", AuthLive)
      const emptyRuntimePage = Next.makeWithRuntime("EmptyRuntime", ManagedRuntime.make(Layer.empty))

      type ExpectedAuthError =
        "Missing implementation for middleware AuthMiddleware - provide its Layer in Next.make or Next.makeWithRuntime"
      type ExpectedOtherError =
        "Missing implementation for middleware OtherMiddleware - provide its Layer in Next.make or Next.makeWithRuntime"
      type ExpectedGenericError =
        "Missing middleware implementation - provide its Layer in Next.make or Next.makeWithRuntime"

      assertType<Equals<Parameters<typeof emptyPage.middleware<typeof AuthMiddleware>>[0], ExpectedAuthError>>()
      assertType<Equals<Parameters<typeof otherOnlyPage.middleware<typeof AuthMiddleware>>[0], ExpectedAuthError>>()
      assertType<Equals<Parameters<typeof emptyRuntimePage.middleware<typeof AuthMiddleware>>[0], ExpectedAuthError>>()
      assertType<
        Equals<
          Parameters<typeof authOnlyPage.middleware<typeof AuthMiddleware | typeof OtherMiddleware>>[0],
          ExpectedOtherError
        >
      >()
      assertType<
        Equals<
          Parameters<typeof emptyPage.middleware<typeof AuthMiddleware | typeof OtherMiddleware>>[0],
          ExpectedAuthError | ExpectedOtherError
        >
      >()
      assertType<
        Equals<
          Parameters<typeof emptyPage.middleware<typeof AuthMiddleware | typeof DynamicMiddleware>>[0],
          ExpectedAuthError | ExpectedGenericError
        >
      >()
      assertType<Equals<Parameters<typeof emptyPage.middleware<typeof DynamicMiddleware>>[0], ExpectedGenericError>>()
      assertType<
        Equals<
          Parameters<typeof emptyPage.middleware<NextMiddleware.TagClassAny>>[0],
          NextMiddleware.TagClassAny
        >
      >()
      assertType<Equals<Parameters<typeof emptyPage.middleware<any>>[0], any>>()
      const _userOnlyPage = Next.make("UserOnly", Layer.succeed(CurrentUser, { id: "1", name: "Alice" }))
      assertType<Equals<Parameters<typeof _userOnlyPage.middleware<typeof AuthMiddleware>>[0], ExpectedAuthError>>()
      assertType<Equals<Parameters<typeof authOnlyPage.middleware<typeof AuthMiddleware>>[0], typeof AuthMiddleware>>()

      authOnlyPage.middleware(AuthMiddleware)
      emptyPage.middleware(
        // @ts-expect-error literal error message must not be accepted when M falls back to TagClassAny
        "Missing middleware implementation - provide its Layer in Next.make or Next.makeWithRuntime"
      )
      otherOnlyPage.middleware(
        // @ts-expect-error AuthMiddleware implementation is missing from OtherLive
        AuthMiddleware
      )
      emptyRuntimePage.middleware(
        // @ts-expect-error AuthMiddleware implementation is missing from empty ManagedRuntime
        AuthMiddleware
      )
      emptyPage.middleware(
        // @ts-expect-error DynamicMiddleware implementation is missing from Layer.empty
        DynamicMiddleware
      )

      const page = emptyPage.middleware(
        // @ts-expect-error AuthMiddleware implementation is missing from Layer.empty
        AuthMiddleware
      )

      const either = yield* Effect.tryPromise({
        try: () => page.build(() => Effect.succeed("ok" as const))(),
        catch: (e) => e as Error
      }).pipe(Effect.either)

      if (either._tag === "Right") {
        assert.fail("Expected missing service error, got success")
      } else {
        const msg = String(either.left)
        assert.ok(/AuthMiddleware/.test(msg), `Expected error mentioning AuthMiddleware, got: ${msg}`)
      }
    }))
})
