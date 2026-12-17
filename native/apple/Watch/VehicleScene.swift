import SceneKit
import Foundation
import CoreGraphics

// Only the selected, locally bundled mesh is decoded. Each surface uses the
// web studio's material name. Credits and modifications in Resources/CREDITS.txt.
final class VehicleScene {
    static let homeAngle = 41.0
    private static let cameraAngle = 41.0
    private struct Asset: Decodable {
        let name, author, license: String
        let parts: [Surface]
    }

    private struct Surface: Decodable {
        let material: String
        let vertices, indices: Data
    }

    let scene = SCNScene()
    let camera = SCNNode()
    let body = SCNNode()
    let credit: String
    private let paint = SCNMaterial()
    private static let legacy = ["red":0xa62332, "silver":0x969daa, "graphite":0x474d53,
                                 "white":0xe6e7e7, "blue":0x20487c, "black":0x232426]
    private static let tones = [
        "caliper":0x920d1f, "plastic":0x302f2c, "tire":0x171920, "glass":0x25303a,
        "window":0x212931, "roof":0x242930, "paint":0x8c9399, "chrome":0xabb0b6,
        "seat":0x6b6965, "trim":0x24272b, "alloy":0x70747d, "tail":0xa02226, "amber":0xe39338,
        "light":0xd8dfe6, "tread":0x18191c, "smoke":0x212932, "satin":0x383b41,
        "grille":0x101113, "diamond":0x8d9298, "drl":0xf8fbfc, "rearLED":0xba192d
    ]

    private func color(_ hex: Int) -> CGColor {
        CGColor(srgbRed: CGFloat((hex >> 16) & 255) / 255, green: CGFloat((hex >> 8) & 255) / 255,
                blue: CGFloat(hex & 255) / 255, alpha: 1)
    }

    init(url: URL) throws {
        let asset = try JSONDecoder().decode(Asset.self, from: Data(contentsOf: url))
        credit = "\(asset.name) · \(asset.author)\n\(asset.license) · Simplified mesh"
        let hasCabin = asset.parts.contains { $0.material == "seat" }
        for part in asset.parts {
            // Interleaved Int16 positions and normals from scripts/watch-mesh.mjs.
            let count = part.vertices.count / 12
            guard count > 0, part.vertices.count % 12 == 0, !part.indices.isEmpty,
                  part.indices.count % 6 == 0, let tone = Self.tones[part.material] else {
                throw CocoaError(.fileReadCorruptFile)
            }
            let unpacked = part.vertices.withUnsafeBytes { bytes -> Data in
                let packed = bytes.bindMemory(to: Int16.self)
                var floats = [Float](repeating: 0, count: packed.count)
                for i in packed.indices {
                    floats[i] = Float(Int16(littleEndian: packed[i])) / (i % 6 < 3 ? 12000 : 32767)
                }
                return floats.withUnsafeBytes { Data($0) }
            }
            let sources = [SCNGeometrySource.Semantic.vertex, .normal].enumerated().map { i, semantic in
                SCNGeometrySource(data: unpacked, semantic: semantic, vectorCount: count, usesFloatComponents: true,
                                  componentsPerVector: 3, bytesPerComponent: 4, dataOffset: i * 12, dataStride: 24)
            }
            let indices = SCNGeometryElement(data: part.indices, primitiveType: .triangles,
                                             primitiveCount: part.indices.count / 6, bytesPerIndex: 2)
            let geo = SCNGeometry(sources: sources, elements: [indices])
            let finish = part.material == "paint" ? paint : SCNMaterial()
            finish.lightingModel = .blinn
            finish.diffuse.contents = color(tone)
            finish.specular.contents = color(part.material == "paint" ? 0xeeeeff : 0x64676a)
            finish.shininess = 0.55
            finish.isDoubleSided = true
            if ["drl", "light"].contains(part.material) { finish.emission.contents = color(0xbecedb) }
            if part.material == "rearLED" { finish.emission.contents = color(0x790513) }
            let node = SCNNode(geometry: geo)
            if hasCabin && ["glass", "window", "roof"].contains(part.material) {
                finish.transparency = part.material == "roof" ? 0.70 : 0.53
                finish.writesToDepthBuffer = false
                node.renderingOrder = 1
            }
            geo.materials = [finish]
            body.addChildNode(node)
        }
        scene.rootNode.addChildNode(body)
        camera.camera = SCNCamera()
        camera.camera?.usesOrthographicProjection = true
        camera.camera?.orthographicScale = asset.name == "Tesla Semi" ? 2.05 : 1.36
        let azimuth = Float(Self.cameraAngle * Double.pi / 180)
        camera.simdPosition = [sin(azimuth) * 9, 9 * tan(Float.pi / 20), -cos(azimuth) * 9]
        camera.look(at: SCNVector3Zero)
        scene.rootNode.addChildNode(camera)
        func light(_ type: SCNLight.LightType, _ intensity: CGFloat, _ origin: SIMD3<Float>) {
            let node = SCNNode()
            let lamp = SCNLight()
            lamp.type = type
            lamp.intensity = intensity
            node.light = lamp
            node.simdPosition = origin
            node.look(at: SCNVector3Zero)
            scene.rootNode.addChildNode(node)
        }
        light(.ambient, 420, [0, 3, 0])
        light(.directional, 890, [4, 7, -4])
        light(.directional, 520, [-3, 2, 4])
        set(paint: "#8c9399", degrees: Self.homeAngle)
    }

    func set(paint name: String, degrees: Double, animate: Bool = false) {
        let hex = name.first == "#" && name.count == 7 ? Int(name.dropFirst(), radix: 16) : Self.legacy[name]
        paint.diffuse.contents = color(hex ?? 0x8c9399)
        // The mesh is centered at export. Only the body turns with the crown.
        SCNTransaction.begin()
        SCNTransaction.animationDuration = animate ? 0.56 : 0
        body.simdOrientation = simd_quatf(angle:Float((degrees - Self.cameraAngle) * .pi / 180), axis:[0,1,0])
        SCNTransaction.commit()
    }
}
