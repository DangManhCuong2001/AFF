import Foundation
import Vision
import AppKit

struct OcrBox: Codable {
    let file: String
    let text: String
    let xPct: Double
    let yPct: Double
    let wPct: Double
    let hPct: Double
}

func containsChinese(_ s: String) -> Bool {
    return s.range(of: "\\p{Han}", options: .regularExpression) != nil
}

let args = Array(CommandLine.arguments.dropFirst())
var results: [OcrBox] = []

for filePath in args {
    guard let image = NSImage(contentsOfFile: filePath),
          let cgImage = image.cgImage(forProposedRect: nil, context: nil, hints: nil) else {
        continue
    }

    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.recognitionLanguages = ["zh-Hans", "zh-Hant"]
    request.usesLanguageCorrection = false

    let handler = VNImageRequestHandler(cgImage: cgImage, options: [:])
    do {
        try handler.perform([request])
        if let observations = request.results {
            for obs in observations {
                guard let candidate = obs.topCandidates(1).first else { continue }
                let text = candidate.string.trimmingCharacters(in: .whitespacesAndNewlines)
                if !containsChinese(text) { continue }

                // Vision boundingBox has origin at bottom-left (0..1); convert to top-left percentages
                let box = obs.boundingBox
                let xPct = max(0, min(100, Double(box.origin.x) * 100.0))
                let wPct = max(0, min(100 - xPct, Double(box.size.width) * 100.0))
                let topY = 1.0 - Double(box.origin.y + box.size.height)
                let yPct = max(0, min(100, topY * 100.0))
                let hPct = max(0, min(100 - yPct, Double(box.size.height) * 100.0))

                results.append(OcrBox(
                    file: URL(fileURLWithPath: filePath).lastPathComponent,
                    text: text,
                    xPct: (xPct * 100).rounded() / 100,
                    yPct: (yPct * 100).rounded() / 100,
                    wPct: (wPct * 100).rounded() / 100,
                    hPct: (hPct * 100).rounded() / 100
                ))
            }
        }
    } catch {
        continue
    }
}

let encoder = JSONEncoder()
if let data = try? encoder.encode(results), let json = String(data: data, encoding: .utf8) {
    print(json)
} else {
    print("[]")
}
