import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import worker from '../_worker.js';

const __nativeSub = globalThis.__EDGETUNNEL_NATIVE_SUB__;

const {
	解析原生订阅格式,
	构建标准化节点列表,
	渲染MihomoYAML,
	渲染EgernYAML,
	渲染Surge节点列表,
	渲染Loon节点列表,
	渲染URI与JSON,
	yamlScalar,
	utf8ToBase64,
} = __nativeSub;

async function md5md5(text) {
	const first = crypto.createHash('md5').update(String(text)).digest('hex');
	return crypto.createHash('md5').update(first.slice(7, 27)).digest('hex').toLowerCase();
}

function makeBaseConfig(overrides = {}) {
	return {
		HOST: 'edge.example.invalid',
		HOSTS: ['edge.example.invalid'],
		UUID: '11111111-1111-4111-8111-111111111111',
		PATH: '/',
		完整节点路径: '/?ed=2560',
		ALPN: 'h2,http/1.1',
		协议类型: 'vless',
		传输协议: 'ws',
		gRPC模式: 'gun',
		gRPCUserAgent: 'CustomGrpcUA/1.0',
		跳过证书验证: false,
		启用0RTT: true,
		TLS分片: null,
		随机路径: false,
		ECH: false,
		ECHConfig: { DNS: 'https://dns.alidns.com/dns-query', SNI: 'cloudflare-ech.com' },
		连接复用: { 启用: false, xmux: { maxConnections: 4 } },
		SS: { 加密方式: 'aes-128-gcm', TLS: true },
		Fingerprint: 'chrome',
		优选订阅生成: {
			local: true,
			本地IP库: { 随机IP: false, 随机数量: 4, 指定端口: -1 },
			SUB: null,
			SUBNAME: 'edgetunnel',
			SUBUpdateTime: 3,
			TOKEN: 'test-token',
		},
		订阅转换配置: {
			SUBAPI: 'https://subapi.example.invalid',
			SUBCONFIG: 'https://config.example.invalid/default.ini',
			SUBEMOJI: false,
			SUBLIST: false,
			UDP: true,
			XUDP: true,
			TLS13: false,
			APPEND_TYPE: false,
			SORT: false,
			EXPAND: true,
		},
		反代: {
			PROXYIP: 'auto',
			SOCKS5: { 启用: null, 全局: false, 账号: '', 白名单: [] },
		},
		TG: {
			启用: false,
			BotToken: null,
			ChatID: null,
		},
		...overrides,
	};
}

test('_worker.js exports only default Worker handler for Cloudflare Workers compatibility', async () => {
	const mod = await import('../_worker.js');
	assert.deepEqual(Object.keys(mod), ['default']);
	assert.equal(typeof mod.default?.fetch, 'function');
});

test('解析原生订阅格式 handles explicit params, shorthands, NATIVE_SUB, and subapi override', () => {
	assert.equal(解析原生订阅格式(new URL('https://w.example.invalid/sub?native=mihomo'), 'curl/8.0', {}), 'mihomo');
	assert.equal(解析原生订阅格式(new URL('https://w.example.invalid/sub?native=clash-meta'), '', {}), 'mihomo');
	assert.equal(解析原生订阅格式(new URL('https://w.example.invalid/sub?format=egern'), '', {}), 'egern');
	assert.equal(解析原生订阅格式(new URL('https://w.example.invalid/sub?native=raw'), '', {}), 'uri');
	assert.equal(解析原生订阅格式(new URL('https://w.example.invalid/sub?native=base64'), '', {}), 'b64');
	assert.equal(解析原生订阅格式(new URL('https://w.example.invalid/sub?native=json'), '', {}), 'json');
	assert.equal(解析原生订阅格式(new URL('https://w.example.invalid/sub?egern'), '', {}), 'egern');
	assert.equal(解析原生订阅格式(new URL('https://w.example.invalid/sub?mihomo'), '', {}), 'mihomo');
	assert.equal(解析原生订阅格式(new URL('https://w.example.invalid/sub?json'), '', {}), 'json');
	assert.equal(解析原生订阅格式(new URL('https://w.example.invalid/sub?uri'), '', {}), 'uri');

	// NATIVE_SUB=true routes by client UA unless subapi=1 or subconverter
	assert.equal(解析原生订阅格式(new URL('https://w.example.invalid/sub'), 'Egern/2.21.0', { NATIVE_SUB: 'true' }), 'egern');
	assert.equal(解析原生订阅格式(new URL('https://w.example.invalid/sub'), 'clash-verge/v2.0 mihomo', { NATIVE_SUB: 'true' }), 'mihomo');
	assert.equal(解析原生订阅格式(new URL('https://w.example.invalid/sub'), 'Surge iOS/5.0', { NATIVE_SUB: 'true' }), 'surge');
	assert.equal(解析原生订阅格式(new URL('https://w.example.invalid/sub'), 'Loon/3.0', { NATIVE_SUB: '1' }), 'loon');
	assert.equal(解析原生订阅格式(new URL('https://w.example.invalid/sub?clash'), 'Mozilla/5.0', { NATIVE_SUB: 'true' }), 'mihomo');

	// Force fallback to SUBAPI & subconverter passthrough
	assert.equal(解析原生订阅格式(new URL('https://w.example.invalid/sub?native=mihomo&subapi=1'), 'mihomo', { NATIVE_SUB: 'true' }), null);
	assert.equal(解析原生订阅格式(new URL('https://w.example.invalid/sub?clash'), 'subconverter/0.9', { NATIVE_SUB: 'true' }, { isSubConverterRequest: true }), null);
	assert.equal(解析原生订阅格式(new URL('https://w.example.invalid/sub?clash'), 'clash-verge', {}), null);
});

test('构建标准化节点列表 parses IPv4/IPv6/domain, deduplicates names, and handles chained proxy & proxyip', () => {
	const cfg = makeBaseConfig({
		HOSTS: ['*.cf.example.invalid', 'two.example.invalid'],
		完整节点路径: '/ws',
		启用0RTT: true,
	});
	const nodes = 构建标准化节点列表({
		完整优选IP: [
			'198.51.100.1:443#HK: [VIP]',
			'198.51.100.2:8443#HK: [VIP]',
			'[2001:db8::1]:2053#IPv6-Node',
			'cf.example.invalid#ProxyIP-Node',
			'198.51.100.3:443#Chain$socks5://user:pass@192.0.2.10:1080',
		],
		反代IP池: ['cf.example.invalid:443'],
		config_JSON: cfg,
		userID: cfg.UUID,
		协议类型: 'vless',
		shuffleHosts: false,
	});

	assert.equal(nodes.length, 5);
	assert.equal(nodes[0].name, 'HK: [VIP]');
	assert.equal(nodes[1].name, 'HK: [VIP] #2');
	assert.match(nodes[0].host, /^[a-z0-9]+\.cf\.example\.invalid$/);
	assert.equal(nodes[1].host, 'two.example.invalid');
	assert.equal(nodes[2].server, '2001:db8::1');
	assert.equal(nodes[2].rawServer, '[2001:db8::1]');
	assert.equal(nodes[2].port, 2053);
	assert.match(nodes[3].path, /\/proxyip=cf\.example\.invalid:443/);
	assert.equal(nodes[4].name, 'Chain');
	assert.match(nodes[4].path, /^\/video\/.+\?ed=2560$/);
});

test('渲染MihomoYAML supports VLESS (WS/gRPC/XHTTP/ECH), Trojan, SS, and safe YAML escaping', () => {
	const vlessWsNodes = 构建标准化节点列表({
		完整优选IP: ['198.51.100.1:443#HK: [VIP]'],
		config_JSON: makeBaseConfig({ ECH: true }),
		userID: '11111111-1111-4111-8111-111111111111',
		协议类型: 'vless',
		shuffleHosts: false,
	});
	const yamlWs = 渲染MihomoYAML(vlessWsNodes);
	assert.match(yamlWs, /proxies:\n  - name: "HK: \[VIP\]"/);
	assert.match(yamlWs, /type: vless/);
	assert.match(yamlWs, /network: ws/);
	assert.match(yamlWs, /ech-opts:\n      enable: true\n      query-server-name: cloudflare-ech\.com/);

	const grpcNodes = 构建标准化节点列表({
		完整优选IP: ['198.51.100.2:443#GRPC'],
		config_JSON: makeBaseConfig({ 传输协议: 'grpc', 完整节点路径: '/mygrpc?ed=2560' }),
		userID: '11111111-1111-4111-8111-111111111111',
		协议类型: 'vless',
		shuffleHosts: false,
	});
	const yamlGrpc = 渲染MihomoYAML(grpcNodes);
	assert.match(yamlGrpc, /network: grpc\n    grpc-opts:\n      grpc-service-name: mygrpc\n      grpc-user-agent: CustomGrpcUA\/1\.0/);

	const xhttpNodes = 构建标准化节点列表({
		完整优选IP: ['198.51.100.3:443#XHTTP'],
		config_JSON: makeBaseConfig({ 传输协议: 'xhttp' }),
		userID: '11111111-1111-4111-8111-111111111111',
		协议类型: 'vless',
		shuffleHosts: false,
	});
	const yamlXhttp = 渲染MihomoYAML(xhttpNodes);
	assert.match(yamlXhttp, /network: xhttp\n    xhttp-opts:\n      path: \/\?ed=2560\n      host: edge\.example\.invalid\n      mode: stream-one/);

	const ssNodes = 构建标准化节点列表({
		完整优选IP: ['198.51.100.4:443#SS-NoTLS'],
		config_JSON: makeBaseConfig({ SS: { 加密方式: 'aes-128-gcm', TLS: false } }),
		userID: '11111111-1111-4111-8111-111111111111',
		协议类型: 'ss',
		shuffleHosts: false,
	});
	assert.equal(ssNodes[0].port, 80);
	const yamlSs = 渲染MihomoYAML(ssNodes);
	assert.match(yamlSs, /type: ss[\s\S]*plugin: v2ray-plugin[\s\S]*tls: false/);
});

test('渲染EgernYAML produces valid Egern schema and skips unsupported transports cleanly', () => {
	const vlessWs = 构建标准化节点列表({
		完整优选IP: ['198.51.100.1:443#Egern-VLESS'],
		config_JSON: makeBaseConfig(),
		userID: '11111111-1111-4111-8111-111111111111',
		协议类型: 'vless',
		shuffleHosts: false,
	});
	const egernVless = 渲染EgernYAML(vlessWs);
	assert.match(egernVless, /  - vless:\n      name: Egern-VLESS/);
	assert.match(egernVless, /user_id: 11111111-1111-4111-8111-111111111111/);
	assert.match(egernVless, /transport:\n        wss:\n          path: \/\?ed=2560\n          headers:\n            Host: edge\.example\.invalid/);

	const trojanWs = 构建标准化节点列表({
		完整优选IP: ['198.51.100.2:443#Egern-Trojan'],
		config_JSON: makeBaseConfig(),
		userID: '11111111-1111-4111-8111-111111111111',
		协议类型: 'trojan',
		shuffleHosts: false,
	});
	const egernTrojan = 渲染EgernYAML(trojanWs);
	assert.match(egernTrojan, /  - trojan:\n      name: Egern-Trojan/);
	assert.match(egernTrojan, /websocket:\n        path: \/\?ed=2560\n        host: edge\.example\.invalid/);

	const xhttpNodes = 构建标准化节点列表({
		完整优选IP: ['198.51.100.3:443#Unsupported'],
		config_JSON: makeBaseConfig({ 传输协议: 'xhttp' }),
		userID: '11111111-1111-4111-8111-111111111111',
		协议类型: 'vless',
		shuffleHosts: false,
	});
	const egernSkipped = 渲染EgernYAML(xhttpNodes);
	assert.match(egernSkipped, /# skipped 1 unsupported node\(s\) for Egern: vless\+xhttp/);
	assert.match(egernSkipped, /proxies: \[\]/);
});

test('渲染Surge节点列表, 渲染Loon节点列表, and 渲染URI与JSON format outputs correctly', () => {
	const trojanNodes = 构建标准化节点列表({
		完整优选IP: ['198.51.100.1:443#HK,01'],
		config_JSON: makeBaseConfig({ 完整节点路径: '/proxyip=1.2.3.4,5.6.7.8' }),
		userID: '11111111-1111-4111-8111-111111111111',
		协议类型: 'trojan',
		isLoonOrSurge: true,
		shuffleHosts: false,
	});
	const surge = 渲染Surge节点列表(trojanNodes);
	assert.match(surge, /HK 01 = trojan, 198\.51\.100\.1, 443, password=11111111-1111-4111-8111-111111111111, sni=edge\.example\.invalid, skip-cert-verify=false, ws=true, ws-path=\/proxyip=1\.2\.3\.4%2C5\.6\.7\.8, ws-headers=Host:"edge\.example\.invalid", udp-relay=true/);

	const loonNodes = 构建标准化节点列表({
		完整优选IP: ['198.51.100.2:443#Loon-VLESS'],
		config_JSON: makeBaseConfig(),
		userID: '11111111-1111-4111-8111-111111111111',
		协议类型: 'vless',
		isLoonOrSurge: true,
		shuffleHosts: false,
	});
	const loon = 渲染Loon节点列表(loonNodes);
	assert.match(loon, /Loon-VLESS = VLESS, 198\.51\.100\.2, 443, "11111111-1111-4111-8111-111111111111", transport=ws, path="\/\?ed=2560"/);

	const uriOut = 渲染URI与JSON('uri', loonNodes, ['vless://extra@192.0.2.1:443#Extra']);
	assert.equal(uriOut.trim().split('\n').length, 2);

	const b64Out = 渲染URI与JSON('b64', loonNodes, []);
	assert.equal(Buffer.from(b64Out, 'base64').toString('utf8'), loonNodes[0].rawUri);
	assert.equal(yamlScalar('true'), '"true"');
	assert.ok(utf8ToBase64('中文测试').length > 0);
});

test('worker.fetch serves native /sub formats end-to-end without calling external SUBAPI', async () => {
	const host = 'worker.example.invalid';
	const adminPass = 'test-admin-password';
	const key = '勿动此默认密钥，有需求请自行通过添加变量KEY进行修改';
	const userIDMD5 = await md5md5(adminPass + key);
	const userID = [userIDMD5.slice(0, 8), userIDMD5.slice(8, 12), '4' + userIDMD5.slice(13, 16), '8' + userIDMD5.slice(17, 20), userIDMD5.slice(20)].join('-');
	const subToken = await md5md5(host + userID);

	const kvStore = new Map([
		['config.json', JSON.stringify(makeBaseConfig({ HOST: host, HOSTS: [host], UUID: userID }))],
		['ADD.txt', '198.51.100.10:443#Demo-HK\n198.51.100.11:8443#Demo-US\n'],
		['tg.json', JSON.stringify({ BotToken: null, ChatID: null })],
		['cf.json', JSON.stringify({ Email: null, GlobalAPIKey: null, AccountID: null, APIToken: null, UsageAPI: 'https://usage.example.invalid/ok' })],
	]);

	const env = {
		ADMIN: adminPass,
		NATIVE_SUB: 'true',
		KV: {
			async get(k) { return kvStore.has(k) ? kvStore.get(k) : null; },
			async put(k, v) { kvStore.set(k, v); },
		},
	};

	const originalFetch = globalThis.fetch;
	const originalDigest = globalThis.crypto.subtle.digest.bind(globalThis.crypto.subtle);
	globalThis.crypto.subtle.digest = async (alg, data) => {
		const name = typeof alg === 'string' ? alg : alg?.name;
		if (String(name || '').toUpperCase() === 'MD5') {
			const buf = crypto.createHash('md5').update(Buffer.from(data)).digest();
			return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
		}
		return originalDigest(alg, data);
	};
	globalThis.fetch = async (input) => {
		const target = typeof input === 'string' ? input : input.url;
		if (target.startsWith('https://usage.example.invalid/')) {
			return new Response(JSON.stringify({ success: false, pages: 0, workers: 0, total: 0, max: 100000 }), {
				status: 200,
				headers: { 'content-type': 'application/json' },
			});
		}
		throw new Error(`Unexpected external fetch: ${target}`);
	};

	const makeReq = (pathAndQuery, ua = 'Mozilla/5.0') => {
		const req = new Request(`https://${host}${pathAndQuery}`, { headers: { 'User-Agent': ua } });
		Object.defineProperty(req, 'cf', { value: { colo: 'HKG', asn: 13335, asOrganization: 'TestISP' } });
		return req;
	};

	const pending = [];
	const ctx = { waitUntil(p) { pending.push(p); } };

	try {
		const resMihomo = await worker.fetch(makeReq(`/sub?token=${subToken}&native=mihomo`), env, ctx);
		assert.equal(resMihomo.status, 200);
		assert.equal(resMihomo.headers.get('X-EdgeTunnel-Native'), 'mihomo');
		assert.match(resMihomo.headers.get('content-type') || '', /yaml/);
		const bodyMihomo = await resMihomo.text();
		assert.match(bodyMihomo, /name: Demo-HK/);
		assert.match(bodyMihomo, /name: Demo-US/);

		// Auto-routing via NATIVE_SUB=true + Egern User-Agent
		const resEgern = await worker.fetch(makeReq(`/sub?token=${subToken}`, 'Egern/2.21.0'), env, ctx);
		assert.equal(resEgern.status, 200);
		assert.equal(resEgern.headers.get('X-EdgeTunnel-Native'), 'egern');
		const bodyEgern = await resEgern.text();
		assert.match(bodyEgern, /- vless:\n      name: Demo-HK/);

		// Surge auto-downgrades VLESS to trojan
		const resSurge = await worker.fetch(makeReq(`/sub?token=${subToken}&native=surge`), env, ctx);
		assert.equal(resSurge.status, 200);
		assert.equal(resSurge.headers.get('X-EdgeTunnel-Native'), 'surge');
		assert.match(await resSurge.text(), /Demo-HK = trojan, 198\.51\.100\.10, 443/);

		// JSON endpoint for Sub-Store / scripts
		const resJson = await worker.fetch(makeReq(`/sub?token=${subToken}&native=json`), env, ctx);
		assert.equal(resJson.status, 200);
		assert.equal(resJson.headers.get('X-EdgeTunnel-Native'), 'json');
		const jsonPayload = JSON.parse(await resJson.text());
		assert.equal(jsonPayload.count, 2);
		assert.equal(jsonPayload.nodes[0].server, '198.51.100.10');

		// Base64 endpoint
		const resB64 = await worker.fetch(makeReq(`/sub?token=${subToken}&native=b64`), env, ctx);
		assert.equal(resB64.status, 200);
		const decoded = Buffer.from(await resB64.text(), 'base64').toString('utf8');
		assert.match(decoded, /^vless:\/\//m);

		await Promise.allSettled(pending);
	} finally {
		globalThis.fetch = originalFetch;
		globalThis.crypto.subtle.digest = originalDigest;
	}
});
