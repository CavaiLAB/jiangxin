/**
 * 编译期断言用的类型工具：只有类型，编译以后什么也不剩。
 *
 * 用来把手写的类型和从 Kun 契约生成的类型对上：Kun 改了接口、这边重新同步契约以后，对不上的地方在类型检查时报错。
 * 写法见 contracts/README.md 的「让手写的类型对得上契约」。
 */

/** T 能赋给 U。不能时在用到它的那一行报错，并指出差在哪个字段。两个方向各写一条，就是互相可赋值。 */
export type AssignableTo<T extends U, U> = T

/** A 与 B 完全相同。用在枚举、状态值这类要一个不差地对上的地方，配合 Expect 用：Expect<Equal<A, B>>。 */
export type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false

/** 只接受 true。 */
export type Expect<T extends true> = T

type CamelCase<S extends string> = S extends `${infer Head}_${infer Tail}` ? `${Head}${Capitalize<CamelCase<Tail>>}` : S

/** 把第一层的 snake_case 键换成 camelCase：契约里线上的字段名（client_id）对页面里的字段名（clientId）。 */
export type CamelKeys<T> = { [K in keyof T as K extends string ? CamelCase<K> : K]: T[K] }

/** 契约里可选的字段，在页面的类型里写成必有、取不到时为 null。 */
export type OptionalAsNull<T> = { [K in keyof T]-?: {} extends Pick<T, K> ? Exclude<T[K], undefined> | null : T[K] }

/** 接口的 JSON 请求体。契约里这个接口没有必填的 JSON 请求体时，在用到它的那一行报错。 */
export type JsonRequestBody<Operation extends { requestBody: { content: { 'application/json': unknown } } }> =
  Operation['requestBody']['content']['application/json']

/** 接口在某个状态码下的 JSON 响应体。契约里没有这个状态码、或者它不回 JSON 时，在用到它的那一行报错。 */
export type JsonResponseBody<
  Operation extends { responses: { [S in Status]: { content: { 'application/json': unknown } } } },
  Status extends number,
> = Operation['responses'][Status]['content']['application/json']

/**
 * 契约里某个路径的 POST 接口的 JSON 请求体。组请求体的地方写 `{ … } satisfies PostJsonBody<paths, '/路径'>`：
 * 多了、少了、写错了字段，那一行报错；契约里这个路径没有 POST、或者没有 JSON 请求体时，它是 never，那一行同样报错。
 */
export type PostJsonBody<Paths, Path extends keyof Paths> =
  Extract<Paths[Path], { post: { requestBody: { content: { 'application/json': unknown } } } }>['post']['requestBody']['content']['application/json']
