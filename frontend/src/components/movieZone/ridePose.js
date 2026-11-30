import * as THREE from 'three'

// [3. 개발 > 프론트엔드] 말 타는 자세 (혜진 영화·드라마 구역 · 해월 드림파크 회전목마, 11/29)
// 캐릭터의 앉기(Sit) 동작은 의자에 앉는 자세라 허벅지가 앞으로 쭉 뻗어요 → 말 위에서는 다리가 말 몸통·목을 뚫고 지나가요.
// 그래서 말에 앉았을 때만, 동작을 다 적용한 뒤 다리·팔 뼈를 다시 돌려서
//  · 허벅지는 말 몸통 양옆으로 벌려 아래로 내리고 (말 옆구리를 감싸듯)
//  · 정강이는 거의 곧게 아래로 (발은 등자 자리)
//  · 두 손은 앞의 놋쇠 기둥을 잡아요.
// 내 캐릭터(CharacterModel)와 다른 사람 캐릭터(RemotePlayer)가 같은 함수를 써서 모두 같은 자세로 보여요.

const HORSE_SEAT_RE = /^park_carousel\/h/ // 회전목마 말 좌석 id (마차 좌석은 의자 자세 그대로)
export const isHorseSeatId = (id) => typeof id === 'string' && HORSE_SEAT_RE.test(id)
// 서서 타는 자리 (열기구 바구니) — 앉지 않고 서 있는 자세로 그려요
export const isStandSeatId = (id) => typeof id === 'string' && (id.startsWith('park_balloon/') || id.startsWith('bugak_view_'))

// 캐릭터 기준 방향 (캐릭터는 +z를 바라봐요). side = +1(캐릭터 왼쪽 = +x) / -1(오른쪽)
// 허벅지: 옆으로 크게 벌리고 · 아래로 · 조금 앞으로
const THIGH = (side) => [side * 0.5, -0.78, 0.38]
// 정강이: 거의 곧게 아래로, 발끝이 살짝 바깥
const SHIN = (side) => [side * 0.08, -1, -0.06]
// 위팔: 앞·아래로 / 아래팔: 앞으로 뻗어 가운데 기둥을 잡아요
const UPPER_ARM = (side) => [side * 0.12, -0.62, 0.74]
const FORE_ARM = (side) => [-side * 0.55, 0.08, 0.8]

const tmpA = new THREE.Vector3()
const tmpB = new THREE.Vector3()
const tmpDir = new THREE.Vector3()
const tmpTarget = new THREE.Vector3()
const tmpQ = new THREE.Quaternion()
const tmpWorld = new THREE.Quaternion()
const tmpParent = new THREE.Quaternion()
const tmpModelQ = new THREE.Quaternion()
const tmpInvModel = new THREE.Matrix4()

// 뼈(bone)가 자식 뼈(child)를 향하는 방향을 target(캐릭터 기준 방향)으로 돌려요. k = 0~1 (섞는 정도)
function aim(bone, child, target, k) {
  bone.getWorldPosition(tmpA)
  child.getWorldPosition(tmpB)
  tmpDir.subVectors(tmpB, tmpA)
  if (tmpDir.lengthSq() < 1e-8) return
  tmpDir.normalize()
  tmpTarget.set(target[0], target[1], target[2]).normalize().applyQuaternion(tmpModelQ)
  tmpQ.setFromUnitVectors(tmpDir, tmpTarget)
  if (k < 1) tmpQ.slerp(IDENTITY, 1 - k)
  bone.getWorldQuaternion(tmpWorld)
  tmpWorld.premultiply(tmpQ)
  bone.parent.getWorldQuaternion(tmpParent)
  bone.quaternion.copy(tmpParent.invert().multiply(tmpWorld))
  bone.updateMatrixWorld(true)
}
const IDENTITY = new THREE.Quaternion()

// 뼈 찾기는 캐릭터마다 한 번만 (매 프레임 이름으로 찾지 않아요)
function bonesOf(model) {
  if (model.userData.rideBones !== undefined) return model.userData.rideBones
  const get = (name) => model.getObjectByName(name)
  const hips = get('Hips')
  const legs = []
  const arms = []
  for (const s of ['Left', 'Right']) {
    const up = get(`${s}UpLeg`)
    const knee = get(`${s}Leg`)
    const foot = get(`${s}Foot`)
    if (up && knee && foot) legs.push({ up, knee, foot })
    const arm = get(`${s}Arm`)
    const fore = get(`${s}ForeArm`)
    const hand = get(`${s}Hand`)
    if (arm && fore && hand) arms.push({ arm, fore, hand })
  }
  model.userData.rideBones = hips && legs.length === 2 ? { hips, legs, arms } : null
  return model.userData.rideBones
}

// 캐릭터 기준 x 좌표로 왼쪽(+1)·오른쪽(-1) 판단 (뼈 이름 말고 실제 위치로 — 모델마다 축이 달라도 맞게)
function sideOf(bone, hips) {
  bone.getWorldPosition(tmpA)
  hips.getWorldPosition(tmpB)
  tmpA.sub(tmpB)
  tmpA.applyMatrix4(tmpInvModel.copy(hipsModelMatrix).invert())
  return tmpA.x >= 0 ? 1 : -1
}
const hipsModelMatrix = new THREE.Matrix4()

/** 말 타는 자세로 다리·팔 고치기. 동작(mixer.update)을 적용한 "뒤"에 불러요. k = 0~1 (앉는 정도) */
export function applyHorsePose(model, k = 1) {
  if (!model || k <= 0.001) return
  const bones = bonesOf(model)
  if (!bones) return
  model.updateMatrixWorld(true)
  model.getWorldQuaternion(tmpModelQ)
  // 회전만 쓰는 행렬 (캐릭터 기준 좌우 판단용)
  hipsModelMatrix.makeRotationFromQuaternion(tmpModelQ)
  for (const leg of bones.legs) {
    const side = sideOf(leg.up, bones.hips)
    aim(leg.up, leg.knee, THIGH(side), k)
    aim(leg.knee, leg.foot, SHIN(side), k)
  }
  for (const a of bones.arms) {
    const side = sideOf(a.arm, bones.hips)
    aim(a.arm, a.fore, UPPER_ARM(side), k)
    aim(a.fore, a.hand, FORE_ARM(side), k)
  }
}

// [3. 개발 > 프론트엔드] 기울어진 의자에 앉기 (11/29 · 회전그네·하늘 그네 타워)
// 그네 의자가 바깥으로 날아오르면 의자가 기울어요 → 앉은 사람도 의자와 같이 기울어져야 의자를 뚫지 않아요.
// seat.quat(의자 방향)·seat.surface(좌판 점)가 있는 좌석에서만 써요. hip = 앉은 자세의 엉덩이 높이.
const tiltTmp = new THREE.Vector3()
/** 내 캐릭터: 모델의 월드 위치(outPos)·방향(outQuat)을 의자에 맞춰요. 기울어진 좌석이 아니면 false */
export function tiltedSeatPose(seat, hip, outPos, outQuat) {
  if (!seat?.quat || !seat.surface) return false
  outQuat.copy(seat.quat)
  outPos.set(0, -hip, 0).applyQuaternion(seat.quat)
  outPos.x += seat.surface[0]
  outPos.y += seat.surface[1]
  outPos.z += seat.surface[2]
  return true
}
/** 다른 사람 캐릭터: 모델을 감싼 그룹(g, 몸통 기준)을 의자 방향으로. 모델은 그룹 안에서 (0, -h - hip, 0)에 있어요 */
export function tiltRemote(g, seat, body, h) {
  if (!seat?.quat || !seat.surface) return false
  tiltTmp.set(0, h, 0).applyQuaternion(seat.quat)
  g.position.set(seat.surface[0] + tiltTmp.x - body.x, seat.surface[1] + tiltTmp.y - body.y, seat.surface[2] + tiltTmp.z - body.z)
  g.quaternion.copy(seat.quat)
  return true
}
