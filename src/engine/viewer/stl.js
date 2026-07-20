import { STLLoader } from 'three/addons/loaders/STLLoader.js'

export function parseStlToGeometry(arrayBuffer) {
  return new STLLoader().parse(arrayBuffer)
}
