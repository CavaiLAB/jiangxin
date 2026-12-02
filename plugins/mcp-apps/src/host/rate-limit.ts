/**
 * 令牌桶限流：每个键一个桶，容量 capacity，每分钟补满 perMinute 个。
 */
export interface RateLimiterOptions {
  /** 每分钟补多少个。 */
  perMinute: number
  /** 桶的容量（允许的突发）；缺省等于 perMinute。 */
  capacity?: number
  now?: () => number
}

export class RateLimiter {
  private readonly buckets = new Map<string, { tokens: number; at: number }>()
  private readonly capacity: number
  private readonly now: () => number

  private readonly options: RateLimiterOptions

  constructor(options: RateLimiterOptions) {
    this.options = options
    this.capacity = options.capacity ?? options.perMinute
    this.now = options.now ?? Date.now
  }

  /** 拿一个令牌；拿不到返回 false。 */
  take(key: string): boolean {
    const now = this.now()
    const bucket = this.buckets.get(key) ?? { tokens: this.capacity, at: now }
    const refill = ((now - bucket.at) / 60_000) * this.options.perMinute
    bucket.tokens = Math.min(this.capacity, bucket.tokens + refill)
    bucket.at = now
    this.buckets.set(key, bucket)
    if (bucket.tokens < 1) return false
    bucket.tokens -= 1
    return true
  }
}
