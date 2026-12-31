var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// ../../AppData/Local/npm-cache/_npx/32026684e21afda6/node_modules/unenv/dist/runtime/_internal/utils.mjs
// @__NO_SIDE_EFFECTS__
function createNotImplementedError(name) {
  return new Error(`[unenv] ${name} is not implemented yet!`);
}
__name(createNotImplementedError, "createNotImplementedError");
// @__NO_SIDE_EFFECTS__
function notImplemented(name) {
  const fn = /* @__PURE__ */ __name(() => {
    throw /* @__PURE__ */ createNotImplementedError(name);
  }, "fn");
  return Object.assign(fn, { __unenv__: true });
}
__name(notImplemented, "notImplemented");
// @__NO_SIDE_EFFECTS__
function notImplementedClass(name) {
  return class {
    __unenv__ = true;
    constructor() {
      throw new Error(`[unenv] ${name} is not implemented yet!`);
    }
  };
}
__name(notImplementedClass, "notImplementedClass");

// ../../AppData/Local/npm-cache/_npx/32026684e21afda6/node_modules/unenv/dist/runtime/node/internal/perf_hooks/performance.mjs
var _timeOrigin = globalThis.performance?.timeOrigin ?? Date.now();
var _performanceNow = globalThis.performance?.now ? globalThis.performance.now.bind(globalThis.performance) : () => Date.now() - _timeOrigin;
var nodeTiming = {
  name: "node",
  entryType: "node",
  startTime: 0,
  duration: 0,
  nodeStart: 0,
  v8Start: 0,
  bootstrapComplete: 0,
  environment: 0,
  loopStart: 0,
  loopExit: 0,
  idleTime: 0,
  uvMetricsInfo: {
    loopCount: 0,
    events: 0,
    eventsWaiting: 0
  },
  detail: void 0,
  toJSON() {
    return this;
  }
};
var PerformanceEntry = class {
  static {
    __name(this, "PerformanceEntry");
  }
  __unenv__ = true;
  detail;
  entryType = "event";
  name;
  startTime;
  constructor(name, options) {
    this.name = name;
    this.startTime = options?.startTime || _performanceNow();
    this.detail = options?.detail;
  }
  get duration() {
    return _performanceNow() - this.startTime;
  }
  toJSON() {
    return {
      name: this.name,
      entryType: this.entryType,
      startTime: this.startTime,
      duration: this.duration,
      detail: this.detail
    };
  }
};
var PerformanceMark = class PerformanceMark2 extends PerformanceEntry {
  static {
    __name(this, "PerformanceMark");
  }
  entryType = "mark";
  constructor() {
    super(...arguments);
  }
  get duration() {
    return 0;
  }
};
var PerformanceMeasure = class extends PerformanceEntry {
  static {
    __name(this, "PerformanceMeasure");
  }
  entryType = "measure";
};
var PerformanceResourceTiming = class extends PerformanceEntry {
  static {
    __name(this, "PerformanceResourceTiming");
  }
  entryType = "resource";
  serverTiming = [];
  connectEnd = 0;
  connectStart = 0;
  decodedBodySize = 0;
  domainLookupEnd = 0;
  domainLookupStart = 0;
  encodedBodySize = 0;
  fetchStart = 0;
  initiatorType = "";
  name = "";
  nextHopProtocol = "";
  redirectEnd = 0;
  redirectStart = 0;
  requestStart = 0;
  responseEnd = 0;
  responseStart = 0;
  secureConnectionStart = 0;
  startTime = 0;
  transferSize = 0;
  workerStart = 0;
  responseStatus = 0;
};
var PerformanceObserverEntryList = class {
  static {
    __name(this, "PerformanceObserverEntryList");
  }
  __unenv__ = true;
  getEntries() {
    return [];
  }
  getEntriesByName(_name, _type) {
    return [];
  }
  getEntriesByType(type) {
    return [];
  }
};
var Performance = class {
  static {
    __name(this, "Performance");
  }
  __unenv__ = true;
  timeOrigin = _timeOrigin;
  eventCounts = /* @__PURE__ */ new Map();
  _entries = [];
  _resourceTimingBufferSize = 0;
  navigation = void 0;
  timing = void 0;
  timerify(_fn, _options) {
    throw createNotImplementedError("Performance.timerify");
  }
  get nodeTiming() {
    return nodeTiming;
  }
  eventLoopUtilization() {
    return {};
  }
  markResourceTiming() {
    return new PerformanceResourceTiming("");
  }
  onresourcetimingbufferfull = null;
  now() {
    if (this.timeOrigin === _timeOrigin) {
      return _performanceNow();
    }
    return Date.now() - this.timeOrigin;
  }
  clearMarks(markName) {
    this._entries = markName ? this._entries.filter((e) => e.name !== markName) : this._entries.filter((e) => e.entryType !== "mark");
  }
  clearMeasures(measureName) {
    this._entries = measureName ? this._entries.filter((e) => e.name !== measureName) : this._entries.filter((e) => e.entryType !== "measure");
  }
  clearResourceTimings() {
    this._entries = this._entries.filter((e) => e.entryType !== "resource" || e.entryType !== "navigation");
  }
  getEntries() {
    return this._entries;
  }
  getEntriesByName(name, type) {
    return this._entries.filter((e) => e.name === name && (!type || e.entryType === type));
  }
  getEntriesByType(type) {
    return this._entries.filter((e) => e.entryType === type);
  }
  mark(name, options) {
    const entry = new PerformanceMark(name, options);
    this._entries.push(entry);
    return entry;
  }
  measure(measureName, startOrMeasureOptions, endMark) {
    let start;
    let end;
    if (typeof startOrMeasureOptions === "string") {
      start = this.getEntriesByName(startOrMeasureOptions, "mark")[0]?.startTime;
      end = this.getEntriesByName(endMark, "mark")[0]?.startTime;
    } else {
      start = Number.parseFloat(startOrMeasureOptions?.start) || this.now();
      end = Number.parseFloat(startOrMeasureOptions?.end) || this.now();
    }
    const entry = new PerformanceMeasure(measureName, {
      startTime: start,
      detail: {
        start,
        end
      }
    });
    this._entries.push(entry);
    return entry;
  }
  setResourceTimingBufferSize(maxSize) {
    this._resourceTimingBufferSize = maxSize;
  }
  addEventListener(type, listener, options) {
    throw createNotImplementedError("Performance.addEventListener");
  }
  removeEventListener(type, listener, options) {
    throw createNotImplementedError("Performance.removeEventListener");
  }
  dispatchEvent(event) {
    throw createNotImplementedError("Performance.dispatchEvent");
  }
  toJSON() {
    return this;
  }
};
var PerformanceObserver = class {
  static {
    __name(this, "PerformanceObserver");
  }
  __unenv__ = true;
  static supportedEntryTypes = [];
  _callback = null;
  constructor(callback) {
    this._callback = callback;
  }
  takeRecords() {
    return [];
  }
  disconnect() {
    throw createNotImplementedError("PerformanceObserver.disconnect");
  }
  observe(options) {
    throw createNotImplementedError("PerformanceObserver.observe");
  }
  bind(fn) {
    return fn;
  }
  runInAsyncScope(fn, thisArg, ...args) {
    return fn.call(thisArg, ...args);
  }
  asyncId() {
    return 0;
  }
  triggerAsyncId() {
    return 0;
  }
  emitDestroy() {
    return this;
  }
};
var performance = globalThis.performance && "addEventListener" in globalThis.performance ? globalThis.performance : new Performance();

// ../../AppData/Local/npm-cache/_npx/32026684e21afda6/node_modules/@cloudflare/unenv-preset/dist/runtime/polyfill/performance.mjs
if (!("__unenv__" in performance)) {
  const proto = Performance.prototype;
  for (const key of Object.getOwnPropertyNames(proto)) {
    if (key !== "constructor" && !(key in performance)) {
      const desc = Object.getOwnPropertyDescriptor(proto, key);
      if (desc) {
        Object.defineProperty(performance, key, desc);
      }
    }
  }
}
globalThis.performance = performance;
globalThis.Performance = Performance;
globalThis.PerformanceEntry = PerformanceEntry;
globalThis.PerformanceMark = PerformanceMark;
globalThis.PerformanceMeasure = PerformanceMeasure;
globalThis.PerformanceObserver = PerformanceObserver;
globalThis.PerformanceObserverEntryList = PerformanceObserverEntryList;
globalThis.PerformanceResourceTiming = PerformanceResourceTiming;

// ../../AppData/Local/npm-cache/_npx/32026684e21afda6/node_modules/unenv/dist/runtime/node/console.mjs
import { Writable } from "node:stream";

// ../../AppData/Local/npm-cache/_npx/32026684e21afda6/node_modules/unenv/dist/runtime/mock/noop.mjs
var noop_default = Object.assign(() => {
}, { __unenv__: true });

// ../../AppData/Local/npm-cache/_npx/32026684e21afda6/node_modules/unenv/dist/runtime/node/console.mjs
var _console = globalThis.console;
var _ignoreErrors = true;
var _stderr = new Writable();
var _stdout = new Writable();
var log = _console?.log ?? noop_default;
var info = _console?.info ?? log;
var trace = _console?.trace ?? info;
var debug = _console?.debug ?? log;
var table = _console?.table ?? log;
var error = _console?.error ?? log;
var warn = _console?.warn ?? error;
var createTask = _console?.createTask ?? /* @__PURE__ */ notImplemented("console.createTask");
var clear = _console?.clear ?? noop_default;
var count = _console?.count ?? noop_default;
var countReset = _console?.countReset ?? noop_default;
var dir = _console?.dir ?? noop_default;
var dirxml = _console?.dirxml ?? noop_default;
var group = _console?.group ?? noop_default;
var groupEnd = _console?.groupEnd ?? noop_default;
var groupCollapsed = _console?.groupCollapsed ?? noop_default;
var profile = _console?.profile ?? noop_default;
var profileEnd = _console?.profileEnd ?? noop_default;
var time = _console?.time ?? noop_default;
var timeEnd = _console?.timeEnd ?? noop_default;
var timeLog = _console?.timeLog ?? noop_default;
var timeStamp = _console?.timeStamp ?? noop_default;
var Console = _console?.Console ?? /* @__PURE__ */ notImplementedClass("console.Console");
var _times = /* @__PURE__ */ new Map();
var _stdoutErrorHandler = noop_default;
var _stderrErrorHandler = noop_default;

// ../../AppData/Local/npm-cache/_npx/32026684e21afda6/node_modules/@cloudflare/unenv-preset/dist/runtime/node/console.mjs
var workerdConsole = globalThis["console"];
var {
  assert,
  clear: clear2,
  // @ts-expect-error undocumented public API
  context,
  count: count2,
  countReset: countReset2,
  // @ts-expect-error undocumented public API
  createTask: createTask2,
  debug: debug2,
  dir: dir2,
  dirxml: dirxml2,
  error: error2,
  group: group2,
  groupCollapsed: groupCollapsed2,
  groupEnd: groupEnd2,
  info: info2,
  log: log2,
  profile: profile2,
  profileEnd: profileEnd2,
  table: table2,
  time: time2,
  timeEnd: timeEnd2,
  timeLog: timeLog2,
  timeStamp: timeStamp2,
  trace: trace2,
  warn: warn2
} = workerdConsole;
Object.assign(workerdConsole, {
  Console,
  _ignoreErrors,
  _stderr,
  _stderrErrorHandler,
  _stdout,
  _stdoutErrorHandler,
  _times
});
var console_default = workerdConsole;

// ../../AppData/Local/npm-cache/_npx/32026684e21afda6/node_modules/wrangler/_virtual_unenv_global_polyfill-@cloudflare-unenv-preset-node-console
globalThis.console = console_default;

// ../../AppData/Local/npm-cache/_npx/32026684e21afda6/node_modules/unenv/dist/runtime/node/internal/process/hrtime.mjs
var hrtime = /* @__PURE__ */ Object.assign(/* @__PURE__ */ __name(function hrtime2(startTime) {
  const now = Date.now();
  const seconds = Math.trunc(now / 1e3);
  const nanos = now % 1e3 * 1e6;
  if (startTime) {
    let diffSeconds = seconds - startTime[0];
    let diffNanos = nanos - startTime[0];
    if (diffNanos < 0) {
      diffSeconds = diffSeconds - 1;
      diffNanos = 1e9 + diffNanos;
    }
    return [diffSeconds, diffNanos];
  }
  return [seconds, nanos];
}, "hrtime"), { bigint: /* @__PURE__ */ __name(function bigint() {
  return BigInt(Date.now() * 1e6);
}, "bigint") });

// ../../AppData/Local/npm-cache/_npx/32026684e21afda6/node_modules/unenv/dist/runtime/node/internal/process/process.mjs
import { EventEmitter } from "node:events";

// ../../AppData/Local/npm-cache/_npx/32026684e21afda6/node_modules/unenv/dist/runtime/node/internal/tty/read-stream.mjs
var ReadStream = class {
  static {
    __name(this, "ReadStream");
  }
  fd;
  isRaw = false;
  isTTY = false;
  constructor(fd) {
    this.fd = fd;
  }
  setRawMode(mode) {
    this.isRaw = mode;
    return this;
  }
};

// ../../AppData/Local/npm-cache/_npx/32026684e21afda6/node_modules/unenv/dist/runtime/node/internal/tty/write-stream.mjs
var WriteStream = class {
  static {
    __name(this, "WriteStream");
  }
  fd;
  columns = 80;
  rows = 24;
  isTTY = false;
  constructor(fd) {
    this.fd = fd;
  }
  clearLine(dir3, callback) {
    callback && callback();
    return false;
  }
  clearScreenDown(callback) {
    callback && callback();
    return false;
  }
  cursorTo(x, y, callback) {
    callback && typeof callback === "function" && callback();
    return false;
  }
  moveCursor(dx, dy, callback) {
    callback && callback();
    return false;
  }
  getColorDepth(env2) {
    return 1;
  }
  hasColors(count3, env2) {
    return false;
  }
  getWindowSize() {
    return [this.columns, this.rows];
  }
  write(str, encoding, cb) {
    if (str instanceof Uint8Array) {
      str = new TextDecoder().decode(str);
    }
    try {
      console.log(str);
    } catch {
    }
    cb && typeof cb === "function" && cb();
    return false;
  }
};

// ../../AppData/Local/npm-cache/_npx/32026684e21afda6/node_modules/unenv/dist/runtime/node/internal/process/node-version.mjs
var NODE_VERSION = "22.14.0";

// ../../AppData/Local/npm-cache/_npx/32026684e21afda6/node_modules/unenv/dist/runtime/node/internal/process/process.mjs
var Process = class _Process extends EventEmitter {
  static {
    __name(this, "Process");
  }
  env;
  hrtime;
  nextTick;
  constructor(impl) {
    super();
    this.env = impl.env;
    this.hrtime = impl.hrtime;
    this.nextTick = impl.nextTick;
    for (const prop of [...Object.getOwnPropertyNames(_Process.prototype), ...Object.getOwnPropertyNames(EventEmitter.prototype)]) {
      const value = this[prop];
      if (typeof value === "function") {
        this[prop] = value.bind(this);
      }
    }
  }
  // --- event emitter ---
  emitWarning(warning, type, code) {
    console.warn(`${code ? `[${code}] ` : ""}${type ? `${type}: ` : ""}${warning}`);
  }
  emit(...args) {
    return super.emit(...args);
  }
  listeners(eventName) {
    return super.listeners(eventName);
  }
  // --- stdio (lazy initializers) ---
  #stdin;
  #stdout;
  #stderr;
  get stdin() {
    return this.#stdin ??= new ReadStream(0);
  }
  get stdout() {
    return this.#stdout ??= new WriteStream(1);
  }
  get stderr() {
    return this.#stderr ??= new WriteStream(2);
  }
  // --- cwd ---
  #cwd = "/";
  chdir(cwd2) {
    this.#cwd = cwd2;
  }
  cwd() {
    return this.#cwd;
  }
  // --- dummy props and getters ---
  arch = "";
  platform = "";
  argv = [];
  argv0 = "";
  execArgv = [];
  execPath = "";
  title = "";
  pid = 200;
  ppid = 100;
  get version() {
    return `v${NODE_VERSION}`;
  }
  get versions() {
    return { node: NODE_VERSION };
  }
  get allowedNodeEnvironmentFlags() {
    return /* @__PURE__ */ new Set();
  }
  get sourceMapsEnabled() {
    return false;
  }
  get debugPort() {
    return 0;
  }
  get throwDeprecation() {
    return false;
  }
  get traceDeprecation() {
    return false;
  }
  get features() {
    return {};
  }
  get release() {
    return {};
  }
  get connected() {
    return false;
  }
  get config() {
    return {};
  }
  get moduleLoadList() {
    return [];
  }
  constrainedMemory() {
    return 0;
  }
  availableMemory() {
    return 0;
  }
  uptime() {
    return 0;
  }
  resourceUsage() {
    return {};
  }
  // --- noop methods ---
  ref() {
  }
  unref() {
  }
  // --- unimplemented methods ---
  umask() {
    throw createNotImplementedError("process.umask");
  }
  getBuiltinModule() {
    return void 0;
  }
  getActiveResourcesInfo() {
    throw createNotImplementedError("process.getActiveResourcesInfo");
  }
  exit() {
    throw createNotImplementedError("process.exit");
  }
  reallyExit() {
    throw createNotImplementedError("process.reallyExit");
  }
  kill() {
    throw createNotImplementedError("process.kill");
  }
  abort() {
    throw createNotImplementedError("process.abort");
  }
  dlopen() {
    throw createNotImplementedError("process.dlopen");
  }
  setSourceMapsEnabled() {
    throw createNotImplementedError("process.setSourceMapsEnabled");
  }
  loadEnvFile() {
    throw createNotImplementedError("process.loadEnvFile");
  }
  disconnect() {
    throw createNotImplementedError("process.disconnect");
  }
  cpuUsage() {
    throw createNotImplementedError("process.cpuUsage");
  }
  setUncaughtExceptionCaptureCallback() {
    throw createNotImplementedError("process.setUncaughtExceptionCaptureCallback");
  }
  hasUncaughtExceptionCaptureCallback() {
    throw createNotImplementedError("process.hasUncaughtExceptionCaptureCallback");
  }
  initgroups() {
    throw createNotImplementedError("process.initgroups");
  }
  openStdin() {
    throw createNotImplementedError("process.openStdin");
  }
  assert() {
    throw createNotImplementedError("process.assert");
  }
  binding() {
    throw createNotImplementedError("process.binding");
  }
  // --- attached interfaces ---
  permission = { has: /* @__PURE__ */ notImplemented("process.permission.has") };
  report = {
    directory: "",
    filename: "",
    signal: "SIGUSR2",
    compact: false,
    reportOnFatalError: false,
    reportOnSignal: false,
    reportOnUncaughtException: false,
    getReport: /* @__PURE__ */ notImplemented("process.report.getReport"),
    writeReport: /* @__PURE__ */ notImplemented("process.report.writeReport")
  };
  finalization = {
    register: /* @__PURE__ */ notImplemented("process.finalization.register"),
    unregister: /* @__PURE__ */ notImplemented("process.finalization.unregister"),
    registerBeforeExit: /* @__PURE__ */ notImplemented("process.finalization.registerBeforeExit")
  };
  memoryUsage = Object.assign(() => ({
    arrayBuffers: 0,
    rss: 0,
    external: 0,
    heapTotal: 0,
    heapUsed: 0
  }), { rss: /* @__PURE__ */ __name(() => 0, "rss") });
  // --- undefined props ---
  mainModule = void 0;
  domain = void 0;
  // optional
  send = void 0;
  exitCode = void 0;
  channel = void 0;
  getegid = void 0;
  geteuid = void 0;
  getgid = void 0;
  getgroups = void 0;
  getuid = void 0;
  setegid = void 0;
  seteuid = void 0;
  setgid = void 0;
  setgroups = void 0;
  setuid = void 0;
  // internals
  _events = void 0;
  _eventsCount = void 0;
  _exiting = void 0;
  _maxListeners = void 0;
  _debugEnd = void 0;
  _debugProcess = void 0;
  _fatalException = void 0;
  _getActiveHandles = void 0;
  _getActiveRequests = void 0;
  _kill = void 0;
  _preload_modules = void 0;
  _rawDebug = void 0;
  _startProfilerIdleNotifier = void 0;
  _stopProfilerIdleNotifier = void 0;
  _tickCallback = void 0;
  _disconnect = void 0;
  _handleQueue = void 0;
  _pendingMessage = void 0;
  _channel = void 0;
  _send = void 0;
  _linkedBinding = void 0;
};

// ../../AppData/Local/npm-cache/_npx/32026684e21afda6/node_modules/@cloudflare/unenv-preset/dist/runtime/node/process.mjs
var globalProcess = globalThis["process"];
var getBuiltinModule = globalProcess.getBuiltinModule;
var workerdProcess = getBuiltinModule("node:process");
var unenvProcess = new Process({
  env: globalProcess.env,
  hrtime,
  // `nextTick` is available from workerd process v1
  nextTick: workerdProcess.nextTick
});
var { exit, features, platform } = workerdProcess;
var {
  _channel,
  _debugEnd,
  _debugProcess,
  _disconnect,
  _events,
  _eventsCount,
  _exiting,
  _fatalException,
  _getActiveHandles,
  _getActiveRequests,
  _handleQueue,
  _kill,
  _linkedBinding,
  _maxListeners,
  _pendingMessage,
  _preload_modules,
  _rawDebug,
  _send,
  _startProfilerIdleNotifier,
  _stopProfilerIdleNotifier,
  _tickCallback,
  abort,
  addListener,
  allowedNodeEnvironmentFlags,
  arch,
  argv,
  argv0,
  assert: assert2,
  availableMemory,
  binding,
  channel,
  chdir,
  config,
  connected,
  constrainedMemory,
  cpuUsage,
  cwd,
  debugPort,
  disconnect,
  dlopen,
  domain,
  emit,
  emitWarning,
  env,
  eventNames,
  execArgv,
  execPath,
  exitCode,
  finalization,
  getActiveResourcesInfo,
  getegid,
  geteuid,
  getgid,
  getgroups,
  getMaxListeners,
  getuid,
  hasUncaughtExceptionCaptureCallback,
  hrtime: hrtime3,
  initgroups,
  kill,
  listenerCount,
  listeners,
  loadEnvFile,
  mainModule,
  memoryUsage,
  moduleLoadList,
  nextTick,
  off,
  on,
  once,
  openStdin,
  permission,
  pid,
  ppid,
  prependListener,
  prependOnceListener,
  rawListeners,
  reallyExit,
  ref,
  release,
  removeAllListeners,
  removeListener,
  report,
  resourceUsage,
  send,
  setegid,
  seteuid,
  setgid,
  setgroups,
  setMaxListeners,
  setSourceMapsEnabled,
  setuid,
  setUncaughtExceptionCaptureCallback,
  sourceMapsEnabled,
  stderr,
  stdin,
  stdout,
  throwDeprecation,
  title,
  traceDeprecation,
  umask,
  unref,
  uptime,
  version,
  versions
} = unenvProcess;
var _process = {
  abort,
  addListener,
  allowedNodeEnvironmentFlags,
  hasUncaughtExceptionCaptureCallback,
  setUncaughtExceptionCaptureCallback,
  loadEnvFile,
  sourceMapsEnabled,
  arch,
  argv,
  argv0,
  chdir,
  config,
  connected,
  constrainedMemory,
  availableMemory,
  cpuUsage,
  cwd,
  debugPort,
  dlopen,
  disconnect,
  emit,
  emitWarning,
  env,
  eventNames,
  execArgv,
  execPath,
  exit,
  finalization,
  features,
  getBuiltinModule,
  getActiveResourcesInfo,
  getMaxListeners,
  hrtime: hrtime3,
  kill,
  listeners,
  listenerCount,
  memoryUsage,
  nextTick,
  on,
  off,
  once,
  pid,
  platform,
  ppid,
  prependListener,
  prependOnceListener,
  rawListeners,
  release,
  removeAllListeners,
  removeListener,
  report,
  resourceUsage,
  setMaxListeners,
  setSourceMapsEnabled,
  stderr,
  stdin,
  stdout,
  title,
  throwDeprecation,
  traceDeprecation,
  umask,
  uptime,
  version,
  versions,
  // @ts-expect-error old API
  domain,
  initgroups,
  moduleLoadList,
  reallyExit,
  openStdin,
  assert: assert2,
  binding,
  send,
  exitCode,
  channel,
  getegid,
  geteuid,
  getgid,
  getgroups,
  getuid,
  setegid,
  seteuid,
  setgid,
  setgroups,
  setuid,
  permission,
  mainModule,
  _events,
  _eventsCount,
  _exiting,
  _maxListeners,
  _debugEnd,
  _debugProcess,
  _fatalException,
  _getActiveHandles,
  _getActiveRequests,
  _kill,
  _preload_modules,
  _rawDebug,
  _startProfilerIdleNotifier,
  _stopProfilerIdleNotifier,
  _tickCallback,
  _disconnect,
  _handleQueue,
  _pendingMessage,
  _channel,
  _send,
  _linkedBinding
};
var process_default = _process;

// ../../AppData/Local/npm-cache/_npx/32026684e21afda6/node_modules/wrangler/_virtual_unenv_global_polyfill-@cloudflare-unenv-preset-node-process
globalThis.process = process_default;

// _worker.js
var { json } = /* @__PURE__ */ (() => {
  function json2(body, status = 200, extraHeaders = {}) {
    return new Response(JSON.stringify(body), {
      status,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        ...extraHeaders
      }
    });
  }
  __name(json2, "json");
  return { json: json2 };
})();
var { handleAuth, verifySession } = (() => {
  const SESSION = "__Host-flwr_session", ATTEMPT = "__Host-flwr_oauth";
  const ATTEMPT_TTL = 600;
  const SESSION_TTL = 7 * 86400;
  const SESSION_RENEW_THRESHOLD = Math.floor(SESSION_TTL / 2);
  const SESSION_ABSOLUTE_MAX = 30 * 86400;
  const now = /* @__PURE__ */ __name(() => Math.floor(Date.now() / 1e3), "now");
  const hex = /* @__PURE__ */ __name((bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(""), "hex");
  const random = /* @__PURE__ */ __name(() => hex(crypto.getRandomValues(new Uint8Array(32))), "random");
  const digest = /* @__PURE__ */ __name(async (value) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))), "digest");
  const hash = /* @__PURE__ */ __name(async (value) => hex(await digest(value)), "hash");
  const challenge = /* @__PURE__ */ __name(async (value) => btoa(String.fromCharCode(...await digest(value))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""), "challenge");
  const valid = /* @__PURE__ */ __name((value) => typeof value === "string" && /^[a-f0-9]{64}$/.test(value), "valid");
  function cookie(request, name) {
    const values = (request.headers.get("Cookie") || "").split(";").map((s) => s.trim()).filter((s) => s.startsWith(name + "="));
    const value = values.length === 1 ? values[0].slice(name.length + 1) : "";
    return valid(value) ? value : null;
  }
  __name(cookie, "cookie");
  const setCookie = /* @__PURE__ */ __name((name, value, age) => name + "=" + value + "; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=" + age, "setCookie");
  function response(body, status, headers = {}, cookies = []) {
    const h = new Headers({ "Cache-Control": "no-store", "Content-Type": "application/json; charset=utf-8", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", ...headers });
    for (const value of cookies) h.append("Set-Cookie", value);
    return new Response(body === null ? null : JSON.stringify(body), { status, headers: h });
  }
  __name(response, "response");
  const redirect = /* @__PURE__ */ __name((location, cookies = []) => response(null, 303, { Location: location }, cookies), "redirect");
  function config2(request, env2) {
    if (!env2.GOOGLE_CLIENT_ID || !env2.GOOGLE_CLIENT_SECRET || !env2.GOOGLE_REDIRECT_URI) return null;
    try {
      const callback = new URL(env2.GOOGLE_REDIRECT_URI), origin = new URL(request.url).origin;
      const local = callback.protocol === "http:" && ["localhost", "127.0.0.1"].includes(callback.hostname);
      if (!local && callback.protocol !== "https:" || callback.origin !== origin || callback.pathname !== "/auth/google/callback" || callback.search || callback.hash || callback.username || callback.password) return null;
      return { origin, callback: callback.href };
    } catch {
      return null;
    }
  }
  __name(config2, "config");
  const q = /* @__PURE__ */ __name((env2, sql, ...params) => env2.DB.prepare(sql).bind(...params), "q");
  function diagnostic(event, status) {
    console.info(JSON.stringify(status === void 0 ? { component: "flwr-auth", event } : { component: "flwr-auth", event, status }));
  }
  __name(diagnostic, "diagnostic");
  const fail = /* @__PURE__ */ __name((event, status) => {
    diagnostic(event, status);
    return redirect("/?auth=error", [setCookie(ATTEMPT, "", 0)]);
  }, "fail");
  async function handleAuth2(request, env2, googleFetch = (url, options) => globalThis.fetch(url, options.body ? { ...options, body: options.body.toString() } : options)) {
    const url = new URL(request.url);
    const methods = { "/auth/google": "GET", "/auth/google/callback": "GET", "/auth/me": "GET", "/auth/logout": "POST" };
    if (!Object.hasOwn(methods, url.pathname)) return response({ error: "not_found" }, 404);
    if (request.method !== methods[url.pathname]) return response({ error: "method_not_allowed" }, 405, { Allow: methods[url.pathname] });
    const cfg = config2(request, env2);
    if (!cfg || !env2.DB) {
      diagnostic("configuration_unavailable", 503);
      return response({ error: "auth_unavailable" }, 503);
    }
    const timedFetch = /* @__PURE__ */ __name(async (url2, options) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 1e4);
      try {
        return await googleFetch(url2, { ...options, signal: controller.signal });
      } finally {
        clearTimeout(timer);
      }
    }, "timedFetch");
    let stage = "request";
    try {
      if (url.pathname === "/auth/google") {
        stage = "initiate";
        const state = random(), verifier = random(), expiry = now() + ATTEMPT_TTL, previous = cookie(request, ATTEMPT);
        await q(env2, "DELETE FROM oauth_attempts WHERE expires_at <= ?", now()).run();
        if (previous) await q(env2, "DELETE FROM oauth_attempts WHERE state_hash = ?", await hash(previous)).run();
        await q(env2, "INSERT INTO oauth_attempts (state_hash,verifier,expires_at) VALUES (?,?,?)", await hash(state), verifier, expiry).run();
        const target = new URL("https://accounts.google.com/o/oauth2/v2/auth");
        target.search = new URLSearchParams({ client_id: env2.GOOGLE_CLIENT_ID, redirect_uri: cfg.callback, response_type: "code", scope: "openid email profile", state, code_challenge: await challenge(verifier), code_challenge_method: "S256", access_type: "online", prompt: "select_account" }).toString();
        diagnostic("attempt_created");
        return redirect(target.href, [setCookie(ATTEMPT, state, ATTEMPT_TTL)]);
      }
      if (url.pathname === "/auth/google/callback") {
        stage = "callback_state";
        diagnostic("callback_received");
        const state = url.searchParams.get("state");
        if (!valid(state)) return fail("state_invalid");
        const browserState = cookie(request, ATTEMPT);
        if (!browserState) return fail("state_cookie_missing_or_invalid");
        if (state !== browserState) return fail("state_mismatch");
        diagnostic("state_verified");
        stage = "consume_attempt";
        const attempt = await q(env2, "DELETE FROM oauth_attempts WHERE state_hash = ? AND expires_at > ? RETURNING verifier", await hash(state), now()).first();
        if (!attempt) return fail("attempt_missing_or_expired");
        diagnostic("attempt_consumed");
        if (url.searchParams.has("error")) return fail("google_authorization_denied");
        const code = url.searchParams.get("code");
        if (!code || code.length > 4096) return fail("authorization_code_missing_or_invalid");
        stage = "token_exchange";
        const tr = await timedFetch("https://oauth2.googleapis.com/token", { method: "POST", redirect: "manual", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ code, client_id: env2.GOOGLE_CLIENT_ID, client_secret: env2.GOOGLE_CLIENT_SECRET, redirect_uri: cfg.callback, grant_type: "authorization_code", code_verifier: attempt.verifier }) });
        if (!tr.ok) return fail("token_exchange_failed", tr.status);
        const token = await tr.json();
        if (typeof token.access_token !== "string" || !token.access_token || String(token.token_type).toLowerCase() !== "bearer") return fail("token_response_invalid");
        diagnostic("token_exchange_succeeded");
        stage = "userinfo";
        const ur = await timedFetch("https://openidconnect.googleapis.com/v1/userinfo", { redirect: "manual", headers: { Authorization: "Bearer " + token.access_token } });
        if (!ur.ok) return fail("userinfo_failed", ur.status);
        const identity = await ur.json();
        if (typeof identity.sub !== "string" || !identity.sub || identity.sub.length > 255 || identity.email_verified !== true || typeof identity.email !== "string" || !identity.email.includes("@") || identity.email.length > 320) return fail("identity_invalid_or_unverified");
        diagnostic("identity_verified");
        stage = "user_upsert";
        const name = typeof identity.name === "string" ? identity.name.slice(0, 120) : null;
        const user2 = await q(env2, "INSERT INTO users (id,auth_subject,email,display_name) VALUES (?,?,?,?) ON CONFLICT(auth_subject) DO UPDATE SET email=excluded.email,display_name=excluded.display_name,updated_at=CURRENT_TIMESTAMP RETURNING id", crypto.randomUUID(), "google:" + identity.sub, identity.email, name).first();
        if (!user2?.id) return fail("user_upsert_no_result");
        diagnostic("user_upserted");
        stage = "session_create";
        const tsNow = now(), session = random(), expiry = tsNow + SESSION_TTL, previous = cookie(request, SESSION);
        await q(env2, "DELETE FROM sessions WHERE expires_at <= ?", tsNow).run();
        if (previous) await q(env2, "DELETE FROM sessions WHERE token_hash = ?", await hash(previous)).run();
        try {
          await q(env2, "INSERT INTO sessions (token_hash,user_id,expires_at,created_at) VALUES (?,?,?,?)", await hash(session), user2.id, expiry, tsNow).run();
        } catch (err) {
          if (!/no such column|no column named/i.test(String(err?.message || ""))) throw err;
          await q(env2, "INSERT INTO sessions (token_hash,user_id,expires_at) VALUES (?,?,?)", await hash(session), user2.id, expiry).run();
        }
        diagnostic("session_created");
        return redirect("/?auth=ok", [setCookie(ATTEMPT, "", 0), setCookie(SESSION, session, SESSION_TTL)]);
      }
      if (url.pathname === "/auth/logout") {
        stage = "logout";
        if (request.headers.get("Origin") !== cfg.origin) return response({ error: "forbidden" }, 403);
        const session = cookie(request, SESSION);
        const account = request.headers.get("X-Flwr-Account");
        if (session && account !== null) {
          const result = await q(env2, "DELETE FROM sessions WHERE token_hash = ? AND user_id = ?", await hash(session), account).run();
          if (result.meta.changes !== 1) return response({ error: "session_changed" }, 403);
        } else if (session) await q(env2, "DELETE FROM sessions WHERE token_hash = ?", await hash(session)).run();
        return response({ ok: true }, 200, {}, [setCookie(SESSION, "", 0)]);
      }
      stage = "session_lookup";
      const { user, renewedCookie } = await verifySession2(request, env2);
      if (!user) return response({ error: "unauthenticated" }, 401);
      return response({ user }, 200, {}, renewedCookie ? [renewedCookie] : []);
    } catch {
      const event = stage + "_exception";
      if (url.pathname === "/auth/google/callback") return fail(event);
      diagnostic(event, 503);
      return response({ error: "auth_unavailable" }, 503);
    }
  }
  __name(handleAuth2, "handleAuth");
  async function verifySession2(request, env2) {
    const session = cookie(request, SESSION);
    if (!session) {
      diagnostic("session_cookie_missing_or_invalid", 401);
      return { user: null, renewedCookie: null };
    }
    const tsNow = now();
    const tokenHash = await hash(session);
    let row = null;
    let supportsCreatedAt = true;
    try {
      row = await q(
        env2,
        "SELECT users.id,users.email,users.display_name,sessions.expires_at,sessions.created_at FROM sessions JOIN users ON users.id=sessions.user_id WHERE sessions.token_hash=? AND sessions.expires_at>?",
        tokenHash,
        tsNow
      ).first();
    } catch (err) {
      if (!/no such column|no column named/i.test(String(err?.message || ""))) throw err;
      supportsCreatedAt = false;
      row = await q(
        env2,
        "SELECT users.id,users.email,users.display_name,sessions.expires_at FROM sessions JOIN users ON users.id=sessions.user_id WHERE sessions.token_hash=? AND sessions.expires_at>?",
        tokenHash,
        tsNow
      ).first();
    }
    if (!row) {
      diagnostic("session_not_found_or_expired", 401);
      return { user: null, renewedCookie: null };
    }
    const createdAt = supportsCreatedAt && Number.isFinite(row.created_at) ? row.created_at : null;
    if (createdAt !== null && tsNow - createdAt >= SESSION_ABSOLUTE_MAX) {
      await q(env2, "DELETE FROM sessions WHERE token_hash = ?", tokenHash).run();
      diagnostic("session_absolute_expired", 401);
      return { user: null, renewedCookie: null };
    }
    let renewedCookie = null;
    const remaining = Number(row.expires_at) - tsNow;
    if (supportsCreatedAt && remaining < SESSION_RENEW_THRESHOLD) {
      const absCap = createdAt !== null ? createdAt + SESSION_ABSOLUTE_MAX : tsNow + SESSION_TTL;
      const nextExpiry = Math.min(tsNow + SESSION_TTL, absCap);
      if (nextExpiry > Number(row.expires_at)) {
        await q(env2, "UPDATE sessions SET expires_at = ? WHERE token_hash = ? AND expires_at = ?", nextExpiry, tokenHash, row.expires_at).run();
        renewedCookie = setCookie(SESSION, session, Math.max(1, nextExpiry - tsNow));
        diagnostic("session_renewed", 200);
      }
    }
    diagnostic("session_verified", 200);
    const user = { id: row.id, email: row.email, display_name: row.display_name };
    return { user, renewedCookie };
  }
  __name(verifySession2, "verifySession");
  return { handleAuth: handleAuth2, verifySession: verifySession2 };
})();
var { journalVault } = /* @__PURE__ */ (() => {
  async function journalVault2(request, env2) {
    try {
      const { user } = await verifySession(request, env2);
      if (!user) return json({ error: "unauthenticated" }, 401);
      if (request.headers.get("X-Flwr-Account") !== user.id) return json({ error: "session_changed" }, 403);
      if (await env2.DB.prepare("SELECT 1 FROM account_deletions WHERE user_id=?").bind(user.id).first()) return json({ error: "deleting" }, 423);
      if (request.method === "GET") {
        const row = await env2.DB.prepare("SELECT revision,envelope FROM journal_vaults WHERE user_id=?").bind(user.id).first();
        return json(row || { revision: 0, envelope: null });
      }
      if (request.method !== "PUT") return json({ error: "method" }, 405);
      if (request.headers.get("Origin") !== new URL(request.url).origin) return json({ error: "origin" }, 403);
      const revision = Number(request.headers.get("If-Match"));
      if (!request.headers.has("If-Match") || !Number.isSafeInteger(revision) || revision < 0) return json({ error: "precondition" }, 428);
      if (Number(request.headers.get("Content-Length")) > 15e5) return json({ error: "size" }, 413);
      const raw = await request.text();
      if (raw.length > 15e5) return json({ error: "size" }, 413);
      let data;
      try {
        data = JSON.parse(raw);
      } catch {
        return json({ error: "invalid" }, 400);
      }
      const b64 = /* @__PURE__ */ __name((s) => typeof s === "string" && /^[A-Za-z0-9+/]+={0,2}$/.test(s) && s.length % 4 === 0, "b64");
      if (data?.vault !== 1 || !b64(data.iv) || data.iv.length !== 16 || !b64(data.salt) || data.salt.length !== 24 || !b64(data.cipher) || data.cipher.length < 24) return json({ error: "invalid" }, 400);
      const envelope = JSON.stringify({ vault: 1, salt: data.salt, iv: data.iv, cipher: data.cipher });
      const r = revision === 0 ? await env2.DB.prepare("INSERT OR IGNORE INTO journal_vaults(user_id,revision,envelope) VALUES(?,1,?)").bind(user.id, envelope).run() : await env2.DB.prepare("UPDATE journal_vaults SET revision=revision+1,envelope=? WHERE user_id=? AND revision=?").bind(envelope, user.id, revision).run();
      return r.meta.changes === 1 ? json({ revision: revision + 1 }) : json({ error: "conflict" }, 409);
    } catch {
      return json({ error: "unavailable" }, 503);
    }
  }
  __name(journalVault2, "journalVault");
  return { journalVault: journalVault2 };
})();
var { handleBilling, regionalPrice } = (() => {
  function regionalPrice2(request) {
    return request.cf?.country === "IN" ? { currency: "inr", amount: 39900, scale: 100 } : { currency: "usd", amount: 1200, scale: 100 };
  }
  __name(regionalPrice2, "regionalPrice");
  function billingConfig(request) {
    return request.cf?.country === "IN" ? { provider: "razorpay", symbol: "\u20B9", amount: 399 } : { provider: "dodo", symbol: "$", amount: 12 };
  }
  __name(billingConfig, "billingConfig");
  const MAX_WEBHOOK_BYTES = 256 * 1024;
  const utf8 = new TextEncoder();
  const hex = /* @__PURE__ */ __name((bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(""), "hex");
  async function sha256Hex(value) {
    return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", utf8.encode(value))));
  }
  __name(sha256Hex, "sha256Hex");
  function constantTimeHexEqual(a, b) {
    if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
    let difference = 0;
    for (let i = 0; i < a.length; i++) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return difference === 0;
  }
  __name(constantTimeHexEqual, "constantTimeHexEqual");
  async function razorpayHmac(secret, value) {
    const key = await crypto.subtle.importKey("raw", utf8.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    return hex(new Uint8Array(await crypto.subtle.sign("HMAC", key, utf8.encode(value))));
  }
  __name(razorpayHmac, "razorpayHmac");
  async function verifyRazorpaySignature(orderId, paymentId, signature, secret) {
    if (![orderId, paymentId, signature, secret].every((value) => typeof value === "string" && value.length > 0)) return false;
    if (!/^[a-f0-9]{64}$/i.test(signature)) return false;
    return constantTimeHexEqual(await razorpayHmac(secret, orderId + "|" + paymentId), signature.toLowerCase());
  }
  __name(verifyRazorpaySignature, "verifyRazorpaySignature");
  async function verifyRazorpayWebhookSignature(rawBody, signature, secret) {
    if (typeof rawBody !== "string" || typeof signature !== "string" || typeof secret !== "string" || !secret) return false;
    if (!/^[a-f0-9]{64}$/i.test(signature)) return false;
    return constantTimeHexEqual(await razorpayHmac(secret, rawBody), signature.toLowerCase());
  }
  __name(verifyRazorpayWebhookSignature, "verifyRazorpayWebhookSignature");
  function razorpayReady(env2) {
    return Boolean(env2.DB && env2.RAZORPAY_KEY_ID && env2.RAZORPAY_KEY_SECRET && env2.RAZORPAY_WEBHOOK_SECRET);
  }
  __name(razorpayReady, "razorpayReady");
  function razorpayAuthorization(env2) {
    return "Basic " + btoa(env2.RAZORPAY_KEY_ID + ":" + env2.RAZORPAY_KEY_SECRET);
  }
  __name(razorpayAuthorization, "razorpayAuthorization");
  async function fetchRazorpayPayment(fetcher, env2, paymentId) {
    return fetcher("https://api.razorpay.com/v1/payments/" + encodeURIComponent(paymentId), {
      method: "GET",
      redirect: "error",
      headers: { Authorization: razorpayAuthorization(env2) },
      signal: AbortSignal.timeout(1e4)
    });
  }
  __name(fetchRazorpayPayment, "fetchRazorpayPayment");
  function dodoMode(env2) {
    const key = typeof env2.DODO_PAYMENTS_API_KEY === "string" ? env2.DODO_PAYMENTS_API_KEY.trim() : "";
    if (key.startsWith("dodo_test_")) return "test_mode";
    if (key.startsWith("dodo_live_")) return "live_mode";
    const declared = typeof env2.DODO_PAYMENTS_ENVIRONMENT === "string" ? env2.DODO_PAYMENTS_ENVIRONMENT.trim() : "";
    return declared === "test_mode" || declared === "live_mode" ? declared : null;
  }
  __name(dodoMode, "dodoMode");
  function dodoBaseUrl(env2) {
    return dodoMode(env2) === "test_mode" ? "https://test.dodopayments.com" : "https://live.dodopayments.com";
  }
  __name(dodoBaseUrl, "dodoBaseUrl");
  function dodoReady(env2) {
    return Boolean(env2.DB && dodoMode(env2) && typeof env2.DODO_PAYMENTS_API_KEY === "string" && env2.DODO_PAYMENTS_API_KEY.trim() && typeof env2.DODO_PRODUCT_ID === "string" && env2.DODO_PRODUCT_ID.trim());
  }
  __name(dodoReady, "dodoReady");
  async function fetchDodoPayment(fetcher, env2, paymentId) {
    return fetcher(dodoBaseUrl(env2) + "/payments/" + encodeURIComponent(paymentId), {
      method: "GET",
      redirect: "error",
      headers: { Authorization: "Bearer " + env2.DODO_PAYMENTS_API_KEY },
      signal: AbortSignal.timeout(1e4)
    });
  }
  __name(fetchDodoPayment, "fetchDodoPayment");
  const DODO_WEBHOOK_TOLERANCE = 300;
  async function verifyDodoWebhookSignature(rawBody, headers, secret, now = Math.floor(Date.now() / 1e3)) {
    if (typeof rawBody !== "string" || typeof secret !== "string" || !secret.startsWith("whsec_")) return false;
    const id = headers.get("webhook-id");
    const timestamp = headers.get("webhook-timestamp");
    const signatureHeader = headers.get("webhook-signature");
    if (!id || !timestamp || !signatureHeader || !/^\d+$/.test(timestamp)) return false;
    if (Math.abs(now - Number(timestamp)) > DODO_WEBHOOK_TOLERANCE) return false;
    let keyBytes;
    try {
      keyBytes = Uint8Array.from(atob(secret.slice(6)), (c) => c.charCodeAt(0));
    } catch {
      return false;
    }
    if (!keyBytes.length) return false;
    const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const expected = hex(new Uint8Array(await crypto.subtle.sign("HMAC", key, utf8.encode(id + "." + timestamp + "." + rawBody))));
    return signatureHeader.split(" ").some((part) => {
      const [version2, value] = part.split(",");
      if (version2 !== "v1" || !value) return false;
      let bytes;
      try {
        bytes = Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
      } catch {
        return false;
      }
      return constantTimeHexEqual(hex(bytes), expected);
    });
  }
  __name(verifyDodoWebhookSignature, "verifyDodoWebhookSignature");
  function verifyDodoPayment(payment, userId, productId, paymentId) {
    if (!payment || payment.payment_id !== paymentId || payment.status !== "succeeded") return false;
    if (payment.refund_status === "full") return false;
    if (payment.currency !== "USD" || !Number.isSafeInteger(payment.total_amount)) return false;
    const tax = payment.tax == null ? 0 : payment.tax;
    if (!Number.isSafeInteger(tax) || payment.total_amount - tax !== 1200) return false;
    if (Array.isArray(payment.discounts) && payment.discounts.length > 0) return false;
    const metadata = payment.metadata || {};
    if (metadata.flwr_user_id !== userId || metadata.flwr_product_id !== productId) return false;
    const cart = payment.product_cart;
    if (!Array.isArray(cart) || cart.length !== 1) return false;
    const item = cart[0];
    if (item?.product_id !== productId || item?.quantity !== 1) return false;
    if (Array.isArray(item.addons) && item.addons.length > 0) return false;
    return true;
  }
  __name(verifyDodoPayment, "verifyDodoPayment");
  async function handleBilling2(request, env2, fetcher = (url, options) => globalThis.fetch(url, options)) {
    const url = new URL(request.url);
    if (url.pathname === "/api/billing/config") {
      if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405, { Allow: "GET" });
      return json(billingConfig(request));
    }
    if (url.pathname === "/api/billing/entitlement") {
      if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405, { Allow: "GET" });
      try {
        const { user } = await verifySession(request, env2);
        if (!user) return json({ error: "unauthenticated" }, 401);
        if (request.headers.get("X-Flwr-Account") !== user.id) return json({ error: "session_changed" }, 403);
        let row = await env2.DB.prepare(
          "SELECT status, source, payment_reference, granted_at, expires_at FROM entitlements WHERE user_id = ? AND feature = 'premium'"
        ).bind(user.id).first();
        if (row?.status === "active" && row.source === "dodo" && row.payment_reference && dodoReady(env2)) {
          try {
            const response = await fetchDodoPayment(fetcher, env2, row.payment_reference);
            if (response.ok) {
              const payment = await response.json();
              if (payment.payment_id === row.payment_reference && payment.metadata?.flwr_user_id === user.id && payment.metadata?.flwr_product_id === env2.DODO_PRODUCT_ID && payment.refund_status === "full") {
                await env2.DB.prepare(
                  "UPDATE entitlements SET status = 'revoked' WHERE user_id = ? AND feature = 'premium' AND source = 'dodo' AND payment_reference = ?"
                ).bind(user.id, row.payment_reference).run();
                row = { ...row, status: "revoked" };
              }
            }
          } catch {
          }
        }
        const notExpired = !row?.expires_at || Date.parse(row.expires_at) > Date.now();
        const active = Boolean(row && row.status === "active" && notExpired);
        return json({
          premium: active,
          status: row ? row.status : "none",
          source: row ? row.source : null,
          grantedAt: row ? row.granted_at : null,
          expiresAt: row ? row.expires_at : null
        });
      } catch {
        return json({ error: "unavailable" }, 503);
      }
    }
    if (url.pathname === "/api/billing/webhooks/dodo") {
      if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405, { Allow: "POST" });
      const secret = typeof env2.DODO_PAYMENTS_WEBHOOK_KEY === "string" ? env2.DODO_PAYMENTS_WEBHOOK_KEY.trim() : "";
      if (!env2.DB || !secret || !dodoReady(env2)) return json({ error: "billing_unavailable" }, 503);
      if (Number(request.headers.get("content-length")) > MAX_WEBHOOK_BYTES) return json({ error: "payload_too_large" }, 413);
      let rawBody;
      try {
        rawBody = await request.text();
      } catch {
        return json({ error: "invalid_request" }, 400);
      }
      if (utf8.encode(rawBody).byteLength > MAX_WEBHOOK_BYTES) return json({ error: "payload_too_large" }, 413);
      if (!await verifyDodoWebhookSignature(rawBody, request.headers, secret)) {
        return json({ error: "invalid_signature" }, 403);
      }
      let event;
      try {
        event = JSON.parse(rawBody);
      } catch {
        return json({ error: "invalid_json" }, 400);
      }
      const eventType = String(event?.type || "unknown");
      if (!["payment.succeeded", "refund.succeeded"].includes(eventType)) return json({ ok: true, ignored: true });
      const paymentId = event?.data?.payment_id;
      if (typeof paymentId !== "string" || !/^[A-Za-z0-9_-]{5,128}$/.test(paymentId)) return json({ ok: true, ignored: true });
      const eventKey = "dodo:" + (request.headers.get("webhook-id") || await sha256Hex(rawBody));
      try {
        const duplicate = await env2.DB.prepare("SELECT event_id FROM webhook_events WHERE event_id = ?").bind(eventKey).first();
        if (duplicate) return json({ ok: true, duplicate: true });
        const paymentResponse = await fetchDodoPayment(fetcher, env2, paymentId);
        if (!paymentResponse.ok) return json({ error: "payment_verification_unavailable" }, 502);
        const payment = await paymentResponse.json();
        if (payment?.payment_id !== paymentId) return json({ ok: true, action: "ignored" });
        const now = Math.floor(Date.now() / 1e3);
        const digest = await sha256Hex(rawBody);
        const statements = [
          env2.DB.prepare("INSERT INTO webhook_events (event_id, provider, event_type, payload_sha256, processed_at) VALUES (?, 'dodo', ?, ?, ?)").bind(eventKey, eventType, digest, now)
        ];
        let action = "ignored";
        const userId = payment.metadata?.flwr_user_id;
        if (payment.refund_status === "full") {
          statements.push(env2.DB.prepare("UPDATE entitlements SET status = 'revoked' WHERE feature = 'premium' AND source = 'dodo' AND payment_reference = ?").bind(paymentId));
          action = "revoke";
        } else if (payment.status === "succeeded" && typeof userId === "string" && userId) {
          const owner = await env2.DB.prepare("SELECT id FROM users WHERE id = ?").bind(userId).first();
          if (owner && verifyDodoPayment(payment, userId, env2.DODO_PRODUCT_ID, paymentId)) {
            statements.push(env2.DB.prepare(
              "INSERT INTO entitlements (id, user_id, feature, source, payment_reference, status, granted_at, expires_at) VALUES (?, ?, 'premium', 'dodo', ?, 'active', CURRENT_TIMESTAMP, NULL) ON CONFLICT(user_id, feature) DO UPDATE SET source = 'dodo', payment_reference = excluded.payment_reference, status = 'active', granted_at = CURRENT_TIMESTAMP, expires_at = NULL WHERE entitlements.status != 'active' OR (entitlements.expires_at IS NOT NULL AND entitlements.expires_at <= CURRENT_TIMESTAMP)"
            ).bind(crypto.randomUUID(), userId, paymentId));
            action = "grant";
          }
        }
        await env2.DB.batch(statements);
        return json({ ok: true, action });
      } catch {
        return json({ error: "unavailable" }, 503);
      }
    }
    if (url.pathname === "/api/billing/dodo/confirm") {
      if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405, { Allow: "POST" });
      if (request.headers.get("origin") !== url.origin) return json({ error: "forbidden" }, 403);
      if (!dodoReady(env2)) return json({ error: "billing_unavailable" }, 503);
      if (Number(request.headers.get("content-length")) > 4096) return json({ error: "payload_too_large" }, 413);
      let body;
      try {
        if (request.headers.get("content-type")?.split(";")[0] !== "application/json") {
          return json({ error: "unsupported_media_type" }, 415);
        }
        body = await request.json();
      } catch {
        return json({ error: "invalid_request" }, 400);
      }
      const paymentId = body?.payment_id;
      if (typeof paymentId !== "string" || !/^[A-Za-z0-9_-]{5,128}$/.test(paymentId)) {
        return json({ error: "invalid_payment_id" }, 400);
      }
      try {
        const { user } = await verifySession(request, env2);
        if (!user) return json({ error: "unauthenticated" }, 401);
        if (request.headers.get("X-Flwr-Account") !== user.id) return json({ error: "session_changed" }, 403);
        const paymentResponse = await fetchDodoPayment(fetcher, env2, paymentId);
        if (!paymentResponse.ok) return json({ error: "payment_verification_unavailable" }, 502);
        const payment = await paymentResponse.json();
        if (!verifyDodoPayment(payment, user.id, env2.DODO_PRODUCT_ID, paymentId)) {
          return json({ error: "payment_not_verified" }, 409);
        }
        const current = await env2.DB.prepare(
          "SELECT status, source, payment_reference, expires_at FROM entitlements WHERE user_id = ? AND feature = 'premium'"
        ).bind(user.id).first();
        const isCurrentActive = current?.status === "active" && (!current.expires_at || Date.parse(current.expires_at) > Date.now());
        if (isCurrentActive && current.source === "dodo" && current.payment_reference === paymentId) {
          return json({ ok: true, premium: true, duplicate: true });
        }
        const eventKey = "dodo:confirm:" + paymentId;
        const existing = await env2.DB.prepare("SELECT event_id FROM webhook_events WHERE event_id = ?").bind(eventKey).first();
        if (existing) {
          return isCurrentActive ? json({ ok: true, premium: true, alreadyActive: true }) : json({ error: "payment_already_processed" }, 409);
        }
        const now = Math.floor(Date.now() / 1e3);
        const digest = await sha256Hex(JSON.stringify({
          payment_id: paymentId,
          user_id: user.id,
          product_id: env2.DODO_PRODUCT_ID,
          total_amount: payment.total_amount,
          currency: payment.currency
        }));
        try {
          await env2.DB.batch([
            env2.DB.prepare(
              "INSERT INTO webhook_events (event_id, provider, event_type, payload_sha256, processed_at) VALUES (?, 'dodo', 'payment.verified', ?, ?)"
            ).bind(eventKey, digest, now),
            env2.DB.prepare(
              "INSERT INTO entitlements (id, user_id, feature, source, payment_reference, status, granted_at, expires_at) VALUES (?, ?, 'premium', 'dodo', ?, 'active', CURRENT_TIMESTAMP, NULL) ON CONFLICT(user_id, feature) DO UPDATE SET source = 'dodo', payment_reference = excluded.payment_reference, status = 'active', granted_at = CURRENT_TIMESTAMP, expires_at = NULL WHERE entitlements.status != 'active' OR (entitlements.expires_at IS NOT NULL AND entitlements.expires_at <= CURRENT_TIMESTAMP)"
            ).bind(crypto.randomUUID(), user.id, paymentId)
          ]);
        } catch (error3) {
          const duplicate = await env2.DB.prepare("SELECT event_id FROM webhook_events WHERE event_id = ?").bind(eventKey).first();
          if (duplicate) {
            const latest = await env2.DB.prepare(
              "SELECT status, source, payment_reference, expires_at FROM entitlements WHERE user_id = ? AND feature = 'premium'"
            ).bind(user.id).first();
            const active = latest?.status === "active" && (!latest.expires_at || Date.parse(latest.expires_at) > Date.now());
            if (active) return json({ ok: true, premium: true, duplicate: true });
            return json({ error: "payment_already_processed" }, 409);
          }
          throw error3;
        }
        return json({ ok: true, premium: true });
      } catch {
        return json({ error: "payment_verification_unavailable" }, 503);
      }
    }
    if (url.pathname === "/api/billing/verify") {
      if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405, { Allow: "POST" });
      if (request.headers.get("origin") !== url.origin) return json({ error: "forbidden" }, 403);
      if (!env2.DB || !env2.RAZORPAY_KEY_ID || !env2.RAZORPAY_KEY_SECRET) return json({ error: "billing_unavailable" }, 503);
      if (Number(request.headers.get("content-length")) > 4096) return json({ error: "payload_too_large" }, 413);
      let data;
      try {
        if (request.headers.get("content-type")?.split(";")[0] !== "application/json") return json({ error: "unsupported_media_type" }, 415);
        data = await request.json();
      } catch {
        return json({ error: "invalid_request" }, 400);
      }
      const orderId = data?.razorpay_order_id;
      const paymentId = data?.razorpay_payment_id;
      const signature = data?.razorpay_signature;
      if (![orderId, paymentId, signature].every((value) => typeof value === "string" && value.length > 0 && value.length <= 128)) {
        return json({ error: "invalid_payment_details" }, 400);
      }
      try {
        const { user } = await verifySession(request, env2);
        if (!user) return json({ error: "unauthenticated" }, 401);
        if (request.headers.get("X-Flwr-Account") !== user.id) return json({ error: "session_changed" }, 403);
        const order = await env2.DB.prepare(
          "SELECT order_id, user_id, amount, currency, status, payment_id FROM razorpay_orders WHERE order_id = ? AND user_id = ?"
        ).bind(orderId, user.id).first();
        if (!order) return json({ error: "order_not_found" }, 404);
        if (order.status === "refunded") return json({ error: "order_refunded" }, 409);
        if (!await verifyRazorpaySignature(order.order_id, paymentId, signature, env2.RAZORPAY_KEY_SECRET)) {
          return json({ error: "invalid_payment_signature" }, 403);
        }
        if (order.status === "paid") {
          return order.payment_id === paymentId ? json({ ok: true, premium: true, duplicate: true }) : json({ error: "order_already_paid" }, 409);
        }
        const paymentResponse = await fetchRazorpayPayment(fetcher, env2, paymentId);
        if (!paymentResponse.ok) return json({ error: "payment_verification_unavailable" }, 502);
        const payment = await paymentResponse.json();
        if (payment.order_id !== order.order_id || payment.amount !== order.amount || payment.currency !== order.currency) {
          return json({ error: "payment_mismatch" }, 409);
        }
        if (payment.status !== "captured") return json({ error: "payment_not_captured" }, 409);
        const eventKey = "razorpay:verify:" + paymentId;
        const existing = await env2.DB.prepare("SELECT event_id FROM webhook_events WHERE event_id = ?").bind(eventKey).first();
        if (existing) return json({ error: "payment_already_processed" }, 409);
        const now = Math.floor(Date.now() / 1e3);
        const digest = await sha256Hex(JSON.stringify(data));
        await env2.DB.batch([
          env2.DB.prepare("INSERT INTO webhook_events (event_id, provider, event_type, payload_sha256, processed_at) VALUES (?, 'razorpay', 'payment.verified', ?, ?)").bind(eventKey, digest, now),
          env2.DB.prepare("UPDATE razorpay_orders SET status = 'paid', payment_id = ?, updated_at = ? WHERE order_id = ? AND user_id = ? AND status = 'created'").bind(paymentId, now, order.order_id, user.id),
          env2.DB.prepare("INSERT INTO entitlements (id, user_id, feature, source, payment_reference, status, granted_at, expires_at) VALUES (?, ?, 'premium', 'razorpay', ?, 'active', CURRENT_TIMESTAMP, NULL) ON CONFLICT(user_id, feature) DO UPDATE SET source = 'razorpay', payment_reference = excluded.payment_reference, status = 'active', granted_at = CURRENT_TIMESTAMP, expires_at = NULL WHERE entitlements.status != 'active' OR (entitlements.expires_at IS NOT NULL AND entitlements.expires_at <= CURRENT_TIMESTAMP)").bind(crypto.randomUUID(), user.id, paymentId)
        ]);
        return json({ ok: true, premium: true });
      } catch {
        return json({ error: "payment_verification_unavailable" }, 503);
      }
    }
    if (url.pathname === "/api/billing/webhooks/razorpay") {
      if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405, { Allow: "POST" });
      if (!env2.DB || !env2.RAZORPAY_WEBHOOK_SECRET || !env2.RAZORPAY_KEY_ID || !env2.RAZORPAY_KEY_SECRET) {
        return json({ error: "billing_unavailable" }, 503);
      }
      if (Number(request.headers.get("content-length")) > MAX_WEBHOOK_BYTES) return json({ error: "payload_too_large" }, 413);
      let rawBody;
      try {
        rawBody = await request.text();
      } catch {
        return json({ error: "invalid_request" }, 400);
      }
      if (utf8.encode(rawBody).byteLength > MAX_WEBHOOK_BYTES) return json({ error: "payload_too_large" }, 413);
      if (!await verifyRazorpayWebhookSignature(rawBody, request.headers.get("x-razorpay-signature"), env2.RAZORPAY_WEBHOOK_SECRET)) {
        return json({ error: "invalid_signature" }, 403);
      }
      let event;
      try {
        event = JSON.parse(rawBody);
      } catch {
        return json({ error: "invalid_json" }, 400);
      }
      const eventType = String(event?.event || "unknown");
      if (!["payment.captured", "refund.processed"].includes(eventType)) return json({ ok: true, ignored: true });
      const eventId = request.headers.get("x-razorpay-event-id") || await sha256Hex(rawBody);
      const eventKey = "razorpay:" + eventId;
      try {
        const duplicate = await env2.DB.prepare("SELECT event_id FROM webhook_events WHERE event_id = ?").bind(eventKey).first();
        if (duplicate) return json({ ok: true, duplicate: true });
        const paymentEntity = eventType === "payment.captured" ? event?.payload?.payment?.entity : null;
        const refundEntity = eventType === "refund.processed" ? event?.payload?.refund?.entity : null;
        let order = null, action = "ignored";
        if (paymentEntity?.order_id && paymentEntity?.id) {
          order = await env2.DB.prepare(
            "SELECT order_id, user_id, amount, currency, status, payment_id FROM razorpay_orders WHERE order_id = ?"
          ).bind(paymentEntity.order_id).first();
          if (order && order.status !== "refunded" && (!order.payment_id || order.payment_id === paymentEntity.id) && paymentEntity.status === "captured" && paymentEntity.amount === order.amount && paymentEntity.currency === order.currency) {
            action = "grant";
          }
        } else if (refundEntity?.payment_id) {
          order = await env2.DB.prepare(
            "SELECT order_id, user_id, amount, currency, status, payment_id FROM razorpay_orders WHERE payment_id = ?"
          ).bind(refundEntity.payment_id).first();
          if (order) {
            const paymentResponse = await fetchRazorpayPayment(fetcher, env2, refundEntity.payment_id);
            if (!paymentResponse.ok) return json({ error: "refund_verification_unavailable" }, 502);
            const payment = await paymentResponse.json();
            if (payment.id === refundEntity.payment_id && payment.amount === order.amount && payment.amount_refunded >= order.amount) action = "revoke";
          }
        }
        const now = Math.floor(Date.now() / 1e3);
        const digest = await sha256Hex(rawBody);
        const statements = [
          env2.DB.prepare("INSERT INTO webhook_events (event_id, provider, event_type, payload_sha256, processed_at) VALUES (?, 'razorpay', ?, ?, ?)").bind(eventKey, eventType, digest, now)
        ];
        if (action === "grant" && order) {
          statements.push(env2.DB.prepare("UPDATE razorpay_orders SET status = 'paid', payment_id = ?, updated_at = ? WHERE order_id = ? AND status != 'refunded'").bind(paymentEntity.id, now, order.order_id));
          statements.push(env2.DB.prepare("INSERT INTO entitlements (id, user_id, feature, source, payment_reference, status, granted_at, expires_at) VALUES (?, ?, 'premium', 'razorpay', ?, 'active', CURRENT_TIMESTAMP, NULL) ON CONFLICT(user_id, feature) DO UPDATE SET source = 'razorpay', payment_reference = excluded.payment_reference, status = 'active', granted_at = CURRENT_TIMESTAMP, expires_at = NULL").bind(crypto.randomUUID(), order.user_id, paymentEntity.id));
        } else if (action === "revoke" && order) {
          statements.push(env2.DB.prepare("UPDATE razorpay_orders SET status = 'refunded', updated_at = ? WHERE order_id = ?").bind(now, order.order_id));
          statements.push(env2.DB.prepare("UPDATE entitlements SET status = 'revoked' WHERE feature = 'premium' AND source = 'razorpay' AND payment_reference = ?").bind(refundEntity.payment_id));
        }
        await env2.DB.batch(statements);
        return json({ ok: true, action });
      } catch {
        return json({ error: "unavailable" }, 503);
      }
    }
    if (url.pathname === "/api/billing/checkout") {
      if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405, { Allow: "POST" });
      if (request.headers.get("origin") !== url.origin) return json({ error: "forbidden" }, 403);
      const isIndia = request.cf?.country === "IN";
      if (isIndia && !razorpayReady(env2) || !isIndia && !dodoReady(env2)) {
        return json({ error: "billing_unavailable" }, 503);
      }
      try {
        const { user } = await verifySession(request, env2);
        if (!user) return json({ error: "unauthenticated" }, 401);
        if (request.headers.get("X-Flwr-Account") !== user.id) return json({ error: "session_changed" }, 403);
        const quote = regionalPrice2(request);
        const { currency, amount } = quote;
        const shown = request.headers.get("X-Flwr-Price");
        if ((url.origin === "https://flwr.space" || shown !== null) && shown !== currency + ":" + amount) {
          return json({ error: "price_changed" }, 409);
        }
        const already = await env2.DB.prepare(
          "SELECT status, expires_at FROM entitlements WHERE user_id = ? AND feature = 'premium'"
        ).bind(user.id).first();
        if (already?.status === "active" && (!already.expires_at || Date.parse(already.expires_at) > Date.now())) {
          return json({ error: "already_premium" }, 409);
        }
        if (isIndia && currency === "inr" && amount === 39900) {
          const receipt = "flwr_" + crypto.randomUUID().replace(/-/g, "").slice(0, 28);
          const orderResponse = await fetcher("https://api.razorpay.com/v1/orders", {
            method: "POST",
            redirect: "error",
            headers: { Authorization: razorpayAuthorization(env2), "Content-Type": "application/json" },
            body: JSON.stringify({
              amount,
              currency: "INR",
              receipt,
              notes: { flwr_user_id: user.id, product: "premium_lifetime" }
            }),
            signal: AbortSignal.timeout(1e4)
          });
          if (!orderResponse.ok) return json({ error: "checkout_unavailable" }, 502);
          const created = await orderResponse.json();
          if (typeof created?.id !== "string" || created.amount !== amount || created.currency !== "INR" || created.status !== "created") {
            return json({ error: "checkout_unavailable" }, 502);
          }
          const now = Math.floor(Date.now() / 1e3);
          await env2.DB.prepare(
            "INSERT INTO razorpay_orders (order_id, user_id, amount, currency, status, created_at, updated_at) VALUES (?, ?, ?, 'INR', 'created', ?, ?)"
          ).bind(created.id, user.id, amount, now, now).run();
          return json({
            provider: "razorpay",
            keyId: env2.RAZORPAY_KEY_ID,
            orderId: created.id,
            amount,
            currency: "INR",
            email: user.email,
            name: user.display_name || ""
          });
        }
        if (!dodoReady(env2) || currency !== "usd" || amount !== 1200) {
          return json({ error: "billing_unavailable" }, 503);
        }
        const sessionPayload = {
          product_cart: [{ product_id: env2.DODO_PRODUCT_ID, quantity: 1 }],
          billing_currency: "USD",
          customer: { email: user.email, name: user.display_name || "" },
          return_url: url.origin + "/?billing=success",
          cancel_url: url.origin + "/?billing=cancelled",
          metadata: {
            flwr_user_id: user.id,
            flwr_product_id: env2.DODO_PRODUCT_ID
          }
        };
        const response = await fetcher(dodoBaseUrl(env2) + "/checkouts", {
          method: "POST",
          redirect: "error",
          headers: {
            Authorization: "Bearer " + env2.DODO_PAYMENTS_API_KEY,
            "Content-Type": "application/json"
          },
          body: JSON.stringify(sessionPayload),
          signal: AbortSignal.timeout(1e4)
        });
        if (!response.ok) return json({ error: "checkout_unavailable" }, 502);
        const checkout = await response.json();
        if (typeof checkout?.session_id !== "string" || typeof checkout?.checkout_url !== "string") {
          return json({ error: "checkout_unavailable" }, 502);
        }
        const parsed = new URL(checkout.checkout_url);
        const allowedHost = dodoMode(env2) === "test_mode" ? "test.checkout.dodopayments.com" : "checkout.dodopayments.com";
        if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.hostname !== allowedHost) {
          return json({ error: "checkout_unavailable" }, 502);
        }
        return json({ provider: "dodo", url: parsed.href });
      } catch {
        return json({ error: "checkout_unavailable" }, 503);
      }
    }
    return json({ error: "not_found" }, 404);
  }
  __name(handleBilling2, "handleBilling");
  return { handleBilling: handleBilling2, regionalPrice: regionalPrice2 };
})();
var worker_default = {
  async fetch(request, env2) {
    const { origin, pathname: path } = new URL(request.url);
    if (!/^\/(api|auth)\//.test(path) && path !== "/health") return env2.ASSETS.fetch(request);
    const prod = origin === "https://flwr.space";
    env2 = { ...env2, GOOGLE_CLIENT_ID: env2.GOOGLE_CLIENT_ID?.trim(), GOOGLE_CLIENT_SECRET: env2.GOOGLE_CLIENT_SECRET?.trim() };
    const google = !!(prod && env2.DB && env2.GOOGLE_CLIENT_ID && env2.GOOGLE_CLIENT_SECRET);
    for (const k of ["RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET", "RAZORPAY_WEBHOOK_SECRET", "DODO_PAYMENTS_API_KEY", "DODO_PRODUCT_ID", "DODO_PAYMENTS_ENVIRONMENT"])
      env2[k] = env2[k]?.trim();
    const razorpayReady = !!(env2.RAZORPAY_KEY_ID && env2.RAZORPAY_KEY_SECRET && env2.RAZORPAY_WEBHOOK_SECRET && env2.DB);
    const dodoEnv = !!env2.DODO_PAYMENTS_API_KEY && (env2.DODO_PAYMENTS_API_KEY.startsWith("dodo_test_") || env2.DODO_PAYMENTS_API_KEY.startsWith("dodo_live_") || env2.DODO_PAYMENTS_ENVIRONMENT === "test_mode" || env2.DODO_PAYMENTS_ENVIRONMENT === "live_mode");
    const dodoReady = !!(dodoEnv && env2.DODO_PRODUCT_ID && env2.DB);
    const price = regionalPrice(request);
    const provider = request.cf?.country === "IN" && price.currency === "inr" && razorpayReady ? "razorpay" : request.cf?.country !== "IN" && dodoReady ? "dodo" : null;
    const billing = !!(google && provider);
    if (path === "/api/features") return json({ google, billing, entitlement: !!(google && env2.DB), razorpay: razorpayReady, dodo: dodoReady, polar: false, provider, price });
    if (path === "/api/billing/config") {
      if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405, { Allow: "GET" });
      return json(request.cf?.country === "IN" ? { provider: "razorpay", symbol: "\u20B9", amount: 399 } : { provider: "dodo", symbol: "$", amount: 12 });
    }
    if (path === "/health" || path === "/api/health") {
      if (!prod) return json({ service: "flwr-pages", status: "isolated", release: 27 });
      try {
        const r = await env2.DB.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name IN ('users','oauth_attempts','sessions','account_deletions','journal_vaults','entitlements','webhook_events','razorpay_orders')").first();
        if (r.n !== 8) throw new Error("base schema incomplete");
        return json({ service: "flwr-pages", database: "connected", release: 27 });
      } catch {
      }
      return json({ error: "database_unavailable" }, 503);
    }
    if (!google) return json({ error: "unavailable" }, 503);
    if (path.startsWith("/auth/")) return handleAuth(request, { DB: env2.DB, GOOGLE_CLIENT_ID: env2.GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET: env2.GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI: origin + "/auth/google/callback" });
    if (path === "/api/journal-vault") return journalVault(request, env2);
    if (prod && env2.DB && env2.RAZORPAY_WEBHOOK_SECRET && path === "/api/billing/webhooks/razorpay")
      return handleBilling(request, env2);
    if (google && env2.DB && path.startsWith("/api/billing/")) return handleBilling(request, env2);
    return json({ error: "not_found" }, 404);
  }
};
export {
  worker_default as default
};
//# sourceMappingURL=bundledWorker-0.008069253332205761.mjs.map
