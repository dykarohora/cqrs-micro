// =============================================
// 非同期イテレータ入門
// =============================================

// -------------------------------------------
// 1. 同期イテレータ（おさらい）
// -------------------------------------------

console.log('=== 1. 同期イテレータ ===')

const numbers = [1, 2, 3]
for (const n of numbers) {
  console.log(n) // 全部メモリにあるので即座に取れる
}

// -------------------------------------------
// 2. 非同期イテレータを自作する
//    「1秒ごとに数字を1つ届ける川」
// -------------------------------------------

console.log('\n=== 2. 自作の非同期イテレータ ===')

async function* countdown(from: number) {
  for (let i = from; i >= 1; i--) {
    await new Promise((resolve) => setTimeout(resolve, 500)) // 0.5秒待つ
    yield i // 値を1つ届ける
  }
}

// countdown(3) は AsyncGenerator<number>
// for await で受け取る
const program2 = (async () => {
  for await (const n of countdown(3)) {
    console.log(`カウント: ${n}`)
  }
})().then(() => console.log('program2 end.'))

// → 0.5秒ごとに「カウント: 3」「カウント: 2」「カウント: 1」と出る

// -------------------------------------------
// 3. NATS の consumer.consume() に近いもの
//    「外から値を push できる川」
// -------------------------------------------

console.log('\n=== 3. キューとして使う非同期イテレータ ===')

function createQueue<T>() {
  const buffer: T[] = []
  const waiters: Array<(value: IteratorResult<T>) => void> = []
  let closed = false

  // 川に値を流し込む（NATS でいう「メッセージ到着」）
  const push = (value: T): void => {
    if (waiters.length > 0) {
      // 待っている for await があればすぐ渡す
      const resolve = waiters.shift()!
      resolve({ value, done: false })
    } else {
      // 待っていなければバッファに積む
      buffer.push(value)
    }
  }

  // 川を閉じる（NATS でいう「接続切断」）
  const close = (): void => {
    closed = true
    for (const resolve of waiters) {
      resolve({ value: undefined as T, done: true })
    }
  }

  // 川本体（AsyncIterable）
  const stream: AsyncIterable<T> = {
    [Symbol.asyncIterator]() {
      return {
        next(): Promise<IteratorResult<T>> {
          if (buffer.length > 0) {
            // バッファに積まれていればすぐ返す
            return Promise.resolve({ value: buffer.shift()!, done: false })
          }
          if (closed) {
            return Promise.resolve({ value: undefined as T, done: true })
          }
          // バッファが空なら届くまで待つ（Promise を保留する）
          return new Promise((resolve) => waiters.push(resolve))
        },
      }
    },
  }

  return { push, close, stream }
}

// 使ってみる
const queue = createQueue<string>()

// 0.3秒ごとにメッセージを push するタイマー（NATS サーバー役）
let count = 0
const timer = setInterval(() => {
  count++
  queue.push(`メッセージ ${count}`)
  if (count === 4) {
    clearInterval(timer)
    queue.close() // 川を閉じる → for await が終わる
  }
}, 300)

// for await で受け取る側（worker-pull 役）
// const program3 = (async () => {
//   for await (const msg of queue.stream) {
//     console.log(`受信: ${msg}`)
//     // ここで await しても次のメッセージは push されてから届く
//   }
// })().then(() => console.log('program3 end'))

console.log('\nfor await が終了（川が閉じられた）')
