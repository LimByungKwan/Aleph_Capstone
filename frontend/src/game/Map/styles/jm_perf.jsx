import { memo, useLayoutEffect, useRef } from 'react'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { useSeason } from '../../seasons.js'

// 애니메이션 구역(JM) 렉 줄이기 — 담당: 지민
//
// 문제: 우리 스타일은 부품(기둥·격자 살·대나무 한 줄기…)마다 <mesh>를 따로 써서, 오브젝트 하나가 메시 수십~수백 개가 됨
//       → 그리기 호출이 너무 많음 (측정: 맵 전체 8,692개 중 애니 구역 5,711개, 대나무 울타리 18m 하나 = 150개)
// 해결: 스타일을 그대로 그린 다음, "안 움직이는" 부품을 오브젝트마다 재질별로 한 덩어리 메시로 합침
//       (모양·색은 그대로, 오브젝트 하나 = 재질 수만큼의 메시 몇 개)
// - 원래 메시는 숨겨 두고(그리지 않음) 합친 메시만 그림
// - 계절이 바뀌거나 다시 그려지면 다시 합침
// - 움직이는 부품(공·빗방울·흔들다리 등)이 있는 스타일에는 씌우지 않음 (jm_japanese.jsx의 목록 참고)
// - 원래 부품에 userData.noMerge = true 를 주면 그 부품은 합치지 않음
//
// 공용 파일(Prop.jsx, MapLayout.jsx)은 고치지 않음: 스타일 컴포넌트를 감싸는 방식

const KEEP = ['position', 'normal', 'uv']

// 같은 모양으로 그려지는 재질끼리 묶기 위한 열쇠 (재질 객체는 메시마다 따로 만들어져서 값으로 비교)
// (11/30) polygonOffset도 열쇠에 넣음 — 빠져 있으면 겹침 방지(깊이 밀기) 재질이 같은 색 일반 재질과 섞여 첫 재질로 그려졌음
function materialKey(m) {
  return [
    m.type, m.color?.getHexString(), m.emissive?.getHexString(), m.emissiveIntensity, m.flatShading, m.side,
    m.transparent, m.opacity, m.map?.uuid, m.vertexColors, m.roughness, m.metalness, m.depthWrite, m.alphaTest, m.toneMapped, m.wireframe,
    m.polygonOffset, m.polygonOffsetFactor, m.polygonOffsetUnits,
  ].join('|')
}

// (11/30 렉) 무늬·빛·투명 없는 일반 재질은 색이 달라도 한 덩어리로 합침 (색은 정점 색으로)
//   예전엔 색마다 한 덩어리라 식당 한 채 = 그리기 34번(나무·회벽·천·기와 색마다). 이렇게 하면 19번 → 구역 전체 합친 메시 2,073 → 1,224
//   조건: MeshStandardMaterial, 텍스처 없음, 불투명, 빛(emissive) 없음, 깊이 밀기 없음, 셰이더 덧칠(onBeforeCompile) 없음
//   실행 중에 색이 바뀌는 재질(약탕 물·건널목 경보등 등)은 투명·빛 재질이거나 noMerge라 여기 안 들어옴
const TEX_SLOTS = ['map', 'normalMap', 'emissiveMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'alphaMap', 'bumpMap', 'lightMap', 'displacementMap', 'envMap']
function isPlain(m) {
  if (!m.isMeshStandardMaterial || m.isMeshPhysicalMaterial || m.transparent || m.vertexColors || m.alphaTest > 0 || m.polygonOffset || m.wireframe) return false
  // 빛 색이 있으면 세기가 0이어도 뺌 (꺼져 있다가 나중에 켜지는 불은 재질을 그대로 써야 켜짐)
  if (m.emissive && m.emissive.getHex() !== 0) return false
  if (m.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile) return false
  return !TEX_SLOTS.some((k) => m[k])
}
function plainKey(m) {
  return ['plain', m.roughness, m.metalness, m.flatShading, m.side, m.depthWrite, m.depthTest, m.toneMapped, m.fog].join('|')
}
// 열쇠마다 재질 하나를 모든 오브젝트가 같이 씀 (셰이더도 하나) — 지우지 않음 (종류가 수십 개뿐)
const PLAIN_MATS = new Map()
function plainMaterial(m, key) {
  if (!PLAIN_MATS.has(key)) {
    PLAIN_MATS.set(key, new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: m.roughness, metalness: m.metalness, flatShading: m.flatShading, side: m.side,
      depthWrite: m.depthWrite, depthTest: m.depthTest, toneMapped: m.toneMapped, fog: m.fog,
    }))
  }
  return PLAIN_MATS.get(key)
}
// 정점 색 = 재질 색 (three는 재질 색을 선형 값으로 들고 있어서 그대로 넣으면 같은 색)
function paint(g, color) {
  const n = g.attributes.position.count
  const arr = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) {
    arr[i * 3] = color.r
    arr[i * 3 + 1] = color.g
    arr[i * 3 + 2] = color.b
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(arr, 3))
}

// 거울처럼 뒤집힌(scale -1) 부품은 삼각형 감김 방향을 되돌려야 앞면이 보임
function flipWinding(g) {
  for (const name of KEEP) {
    const a = g.attributes[name]
    if (!a) continue
    const s = a.itemSize
    const arr = a.array
    for (let i = 0; i < a.count; i += 3) {
      for (let k = 0; k < s; k++) {
        const t = arr[(i + 1) * s + k]
        arr[(i + 1) * s + k] = arr[(i + 2) * s + k]
        arr[(i + 2) * s + k] = t
      }
    }
    a.needsUpdate = true
  }
}

function prepare(mesh, rel) {
  let g = mesh.geometry
  if (!g?.attributes?.position) return null
  g = g.index ? g.toNonIndexed() : g.clone()
  for (const name of Object.keys(g.attributes)) if (!KEEP.includes(name)) g.deleteAttribute(name)
  if (!g.attributes.normal) g.computeVertexNormals()
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2))
  g.morphAttributes = {}
  g.clearGroups()
  g.applyMatrix4(rel)
  if (rel.determinant() < 0) flipWinding(g)
  return g
}

// 이 메시를 합쳐도 되는지: 스스로 또는 조상 중 하나라도 의도적으로 숨긴 것(visible=false)이 아니어야 함
function shouldMerge(o, root) {
  if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || Array.isArray(o.material) || o.userData.noMerge) return false
  if (!o.visible && !o.userData.__jmMerged) return false
  for (let p = o.parent; p && p !== root; p = p.parent) if (!p.visible || p.userData.noMerge) return false
  return true
}

// NearOnly(jm_yutoya.jsx)도 묶음 안에서 같은 방식으로 합칠 수 있게 내보냄
export function rebuild(root, holder) {
  for (const c of [...holder.children]) {
    c.geometry.dispose()
    holder.remove(c)
  }
  root.updateWorldMatrix(true, true)
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert()
  const rel = new THREE.Matrix4()
  const groups = new Map()
  root.traverse((o) => {
    if (!shouldMerge(o, root)) return
    rel.multiplyMatrices(inv, o.matrixWorld)
    const g = prepare(o, rel)
    if (!g) return
    const plain = isPlain(o.material)
    const key = plain ? plainKey(o.material) : materialKey(o.material)
    if (plain) paint(g, o.material.color)
    if (!groups.has(key)) groups.set(key, { material: plain ? plainMaterial(o.material, key) : o.material, list: [], sources: [] })
    const entry = groups.get(key)
    entry.list.push(g)
    entry.sources.push(o)
  })
  for (const { material, list, sources } of groups.values()) {
    const merged = list.length === 1 ? list[0] : mergeGeometries(list, false)
    if (list.length > 1) list.forEach((g) => g.dispose())
    if (!merged) continue // 합치기 실패하면 원래 메시를 그대로 둠
    merged.computeBoundingSphere()
    const mesh = new THREE.Mesh(merged, material)
    mesh.matrixAutoUpdate = false
    mesh.receiveShadow = true
    holder.add(mesh)
    for (const s of sources) {
      s.visible = false
      s.userData.__jmMerged = true
    }
  }
}

// 스타일 컴포넌트를 감싸서 정적 부품을 합쳐 그리게 함
export function withMerge(Style) {
  function Merged(props) {
    const root = useRef(null)
    const holder = useRef(null)
    // 계절이 바뀌면 이 래퍼도 다시 그려져서 다시 합침 (안쪽 스타일만 바뀌고 합친 메시가 옛 모양으로 남는 일 방지)
    const season = useSeason()
    useLayoutEffect(() => {
      if (root.current && holder.current) rebuild(root.current, holder.current)
    })
    useLayoutEffect(
      () => () => {
        for (const c of [...(holder.current?.children ?? [])]) c.geometry.dispose()
      },
      [],
    )
    return (
      <>
        <group ref={root}>
          <Style {...props} season={season} />
        </group>
        <group ref={holder} />
      </>
    )
  }
  Merged.displayName = `Merged(${Style.displayName || Style.name})`
  // (11/27) memo: 위(장면)가 다시 그려질 때마다 합치기를 처음부터 다시 했음 — 로그인 순간 애니 구역 건물 전부를 지웠다 다시 합쳐서
  //   입장이 늦어진 주원인 중 하나(프로파일: convertBufferAttribute·mergeAttributes·destroyGeometry).
  //   받는 값(item)은 맵 데이터의 같은 객체라서, 값이 그대로면 다시 그리지도 합치지도 않음. 계절이 바뀌면 useSeason으로 다시 합침
  return memo(Merged)
}

// 스타일 묶음에 한꺼번에 씌우기 (skip 목록의 스타일은 그대로)
export function mergeStyles(styles, skip) {
  return Object.fromEntries(Object.entries(styles).map(([name, Style]) => [name, skip.has(name) ? Style : withMerge(Style)]))
}
