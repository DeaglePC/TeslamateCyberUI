import SwiftUI
import SceneKit
import MapKit
import ImageIO

private let sky = Color(red:0.40,green:0.70,blue:1)
private let mint = Color(red:0.33,green:0.86,blue:0.69)
private func num(_ value:Double?,_ places:Int=0) -> String {
    guard let value, value.isFinite else { return "—" }
    return String(format:"%.*f",places,value)
}

struct WristBoard: View {
    let car: Glance
    let needsPhone: Bool
    let refresh: () -> Void
    var openPricing: ((Glance.Activity, @escaping (Bool) -> Void) -> Void)?
    private var low:Bool { (car.battery ?? 100) <= 20 && car.charging != true }
    private var accent: Color {
        guard let hex = car.themeAccent, hex.count == 7, hex.first == "#",
              let rgb = UInt32(hex.dropFirst(), radix: 16) else { return sky }
        return Color(red: Double(rgb >> 16) / 255, green: Double((rgb >> 8) & 255) / 255,
                     blue: Double(rgb & 255) / 255)
    }

    var body: some View {
        Group {
            if !car.connected || car.empty == true || car.at == nil {
                VStack(spacing:6) {
                    Image(systemName:"iphone").foregroundStyle(accent)
                    Text(car.connected ? car.label("等待车辆数据","Waiting for data") : car.label("尚未连接","Not connected")).font(.headline)
                    Text(car.label("请在 iPhone 上打开「Watt a Drive」并连接服务器。","Open Watt a Drive on your iPhone and connect to a server."))
                        .font(.footnote).foregroundStyle(.secondary).multilineTextAlignment(.center)
                    Button(car.label("检查同步","Check sync"),action:refresh).tint(accent)
                }
            } else {
                TabView {
                    status
                    activity(car.drive,drive:true)
                    activity(car.charge,drive:false)
                }
                #if os(watchOS)
                .tabViewStyle(.verticalPage)
                #endif
            }
        }
        .monospacedDigit().tint(accent)
        .background { WristWallpaper(data: car.wallpaper).ignoresSafeArea() }
    }
    private var status:some View {
        VStack(alignment:.leading,spacing:4) {
            NavigationLink {
                Inspector(car:car,refresh:refresh)
            } label: {
                HStack(spacing:4) {
                    Text(car.name ?? "Tesla").font(.headline).lineLimit(1).foregroundStyle(.white)
                    Image(systemName:"chevron.right").font(.caption2).foregroundStyle(accent)
                    Spacer()
                }
            }.buttonStyle(.plain)
            HStack(alignment:.lastTextBaseline,spacing:4) {
                Text(num(car.battery)+"%").font(.system(size:42,weight:.semibold,design:.rounded)).foregroundStyle(low ? .orange:.primary)
                Spacer(minLength:0)
                Text(num(car.range)+" "+(car.unit ?? "km")).font(.headline)
            }.lineLimit(1).minimumScaleFactor(0.60)
            GeometryReader { frame in
                let level = max(0,min(car.battery ?? 0,100))/100
                let tint: Color = low ? .orange : car.charging == true ? mint : accent
                ZStack(alignment:.leading) {
                    Capsule().fill(.white.opacity(0.18))
                    Capsule().fill(tint).frame(width:frame.size.width * CGFloat(level))
                }
            }.frame(height:6).padding(.vertical,3).accessibilityHidden(true)
            if car.stale == true || needsPhone || (car.updated?.timeIntervalSinceNow ?? 0) < -600 {
                Button(action:refresh) {
                    HStack {
                        Image(systemName:"arrow.clockwise")
                        Text(needsPhone ? car.label("请打开 iPhone","Open on iPhone"):car.label("刷新","Refresh"))
                        Spacer()
                        if let updated=car.updated { Text(updated,style:.time) }
                    }.lineLimit(1).minimumScaleFactor(0.7)
                }.buttonStyle(.plain).font(.footnote).foregroundStyle(.orange)
            } else if car.charging == true {
                HStack(spacing:3) {
                    Image(systemName:"bolt.fill")
                    Text(car.label("充电中","Charging"))
                    Spacer()
                    if let eta=car.eta {Text(eta,style:.time)}
                    else { Text(num(car.power,1)+" kW") }
                }.font(.footnote).foregroundStyle(mint)
            } else {
                Text(low ? car.label("电量偏低","Low battery") :
                    car.state == "asleep" ? car.label("休眠","Asleep") :
                    car.state == "driving" ? car.label("行驶中","Driving") :
                    car.state == "offline" ? car.label("离线","Offline") : car.label("已停车","Parked"))
                    .font(.footnote).foregroundStyle(low ? .orange:.secondary)
            }
            NavigationLink {
                if let lat=car.latitude,let lon=car.longitude {
                    let position = CLLocationCoordinate2D(latitude:lat,longitude:lon)
                    Map(initialPosition:.region(MKCoordinateRegion(center:position,latitudinalMeters:800,longitudinalMeters:800))){
                        Marker(car.location ?? "Tesla",coordinate:position)
                    }
                } else { Text(car.location ?? car.label("暂无定位","No location")) }
            } label: {
                Label(car.location ?? car.label("车辆位置","Location"),systemImage:"location.fill")
                    .lineLimit(1).font(.footnote).minimumScaleFactor(0.8).foregroundStyle(.white)
                    .frame(maxWidth:.infinity,minHeight:34).background(.white.opacity(0.13),in:Capsule())
            }.buttonStyle(.plain)
        }
    }
    @ViewBuilder
    private func activity(_ value:Glance.Activity?,drive:Bool) -> some View {
        let title=drive ? car.label("最近行程","Last drive") : car.label("最近充电","Last charge")
        if let v=value {
            VStack(alignment:.leading,spacing:6) {
                Text(title).font(.headline)
                Text(drive ? num(car.distance(v.distance),1)+" "+(car.unit ?? "km"):num(v.energy,1)+" kWh")
                    .font(.system(size:32,weight:.semibold,design:.rounded)).foregroundStyle(drive ? sky:mint)
                    .lineLimit(1).minimumScaleFactor(0.6)
                Text(drive ? [v.from,v.to].compactMap{$0}.joined(separator:" → "):v.location ?? "—")
                    .lineLimit(2).font(.footnote)
                NavigationLink {
                    List {
                        if drive, let date = Glance.Activity.time(v.start) {
                            Text(date.formatted(date:.abbreviated,time:.shortened))
                        }
                        if !drive {
                            Text(v.location ?? "—").font(.footnote)
                            stamp(car.label("开始","Start"),v.start,v.before)
                            stamp(v.end == nil ? car.label("当前","Now") : car.label("结束","End"),v.end,v.after)
                        }
                        Text(num(v.min)+" min")
                        if drive { Text(num(v.before)+"% → "+num(v.after)+"%") }
                        if let wh=v.efficiency,drive {
                            Text(num(car.unit=="mi" ? wh/0.621371 : wh)+" Wh/"+(car.unit ?? "km"))
                        }
                        if let cost=v.cost { Text("¥ "+num(cost,2)) }
                        if !drive, v.id != nil, let openPricing {
                            PhonePricingButton(car:car,charge:v,open:openPricing)
                        }
                    }.navigationTitle(title)
                } label: {
                    Text(car.label("详情","Details")).font(.footnote.weight(.semibold)).foregroundStyle(drive ? sky:mint)
                        .frame(maxWidth:.infinity,minHeight:34)
                        .background((drive ? sky:mint).opacity(0.15),in:Capsule())
                }.buttonStyle(.plain)
            }.frame(maxWidth:.infinity,alignment:.leading)
        } else { Text(car.label("暂无记录","No activity")) }
    }
    private func stamp(_ title:String,_ text:String?,_ level:Double?) -> some View {
        VStack(alignment:.leading,spacing:3) {
            HStack { Text(title); Spacer(); Text(num(level)+"%").foregroundStyle(mint) }
            if let date = Glance.Activity.time(text) {
                Text(date.formatted(date:.abbreviated,time:.shortened)).font(.caption2).foregroundStyle(.secondary)
            }
        }
    }
}

private struct PhonePricingButton: View {
    let car: Glance
    let charge: Glance.Activity
    let open: (Glance.Activity, @escaping (Bool) -> Void) -> Void
    @State private var waiting = false
    @State private var opened: Bool?
    var body: some View {
        Button {
            waiting = true
            opened = nil
            open(charge) { ok in
                waiting = false
                opened = ok
            }
        } label: {
            Label(car.label("围栏与电价","Fence & pricing"),systemImage:"iphone")
        }.disabled(waiting)
        if let opened {
            Text(opened ? car.label("请在 iPhone 上确认。","Confirm on iPhone.")
                        : car.label("请在 iPhone 上打开「Watt a Drive」并刷新后重试。","Open Watt a Drive on your iPhone, refresh and try again."))
                .font(.footnote).foregroundStyle(.secondary)
        }
    }
}

private struct Inspector: View {
    let car: Glance
    let refresh: ()->Void
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var angle = VehicleScene.homeAngle
    @State private var model: VehicleScene?
    var body: some View {
        ScrollView {
            VStack(spacing:6) {
                if let model {
                    SceneView(scene:model.scene,pointOfView:model.camera,preferredFramesPerSecond:24)
                        .aspectRatio(1.83,contentMode:.fit)
                        #if os(watchOS)
                        .focusable()
                        .digitalCrownRotation($angle,from:0,through:360,by:3,sensitivity:.low,isContinuous:true,isHapticFeedbackEnabled:false)
                        #endif
                        .onChange(of:angle){_,value in
                            model.set(paint:car.vehicleColor,degrees:value,
                                      animate:value == VehicleScene.homeAngle && !reduceMotion)
                        }
                        .task(id:angle) {
                            guard angle != VehicleScene.homeAngle else {return}
                            do { try await Task.sleep(for:.seconds(5)) } catch { return }
                            angle = VehicleScene.homeAngle
                        }
                        .onChange(of:car.vehicleColor){_,value in model.set(paint:value,degrees:angle) }
                }
                info(car.label("车内 / 外","In / out"),car.temp(car.cabin)+" / "+car.temp(car.outside))
                info(car.label("里程","Odometer"),num(car.distance(car.odometer))+" "+(car.unit ?? "km"))
                info(car.label("服务器","Server"),car.stale == true ? car.label("已断开","Offline"):car.label("已连接","Connected"))
                info(car.label("高德 Key","AMap key"),car.mapKeySaved == true ? car.label("已配置","Set"):car.label("未配置","Unset"))
                info(car.label("数据库","Database"),car.databaseSize)
                if let date=car.updated {Text(date.formatted(date:.omitted,time:.standard)).foregroundStyle(.secondary)}
                Button(car.label("刷新","Refresh"),action:refresh)
                Text(car.label("请在 iPhone 上管理连接与地图。","Manage your server and maps on iPhone.")).foregroundStyle(.secondary)
                if let model { Text(model.credit).font(.caption2).foregroundStyle(.secondary) }
            }.font(.footnote)
        }.navigationTitle(car.name ?? "Tesla")
        .onChange(of:car.vehicleKey,initial:true) { _, key in
            model = nil
            guard let key, let url = Bundle.main.url(forResource:"vehicle-" + key,withExtension:"json") else {return}
            angle = VehicleScene.homeAngle
            model = try? VehicleScene(url:url)
            model?.set(paint:car.vehicleColor,degrees:angle)
        }
    }
    private func info(_ name:String,_ value:String)->some View {
        HStack { Text(name).foregroundStyle(.secondary);Spacer(minLength:2);Text(value) }
            .lineLimit(1).minimumScaleFactor(0.68)
    }
}

private struct WristWallpaper: View {
    let data: Data?
    @Environment(\.accessibilityReduceTransparency) private var reduceTransparency
    @Environment(\.colorSchemeContrast) private var contrast
    @State private var photo: CGImage?

    var body: some View {
        GeometryReader { bounds in
            if let photo, !reduceTransparency, contrast != .increased {
                Image(decorative: photo, scale: 1)
                    .resizable().scaledToFill()
                    .frame(width: bounds.size.width, height: bounds.size.height)
                    .clipped().opacity(0.29)
            }
        }
        .background(Color.black)
        .task(id: data) {
            photo = nil
            guard let bytes = data, bytes.count <= 12 * 1024 else { return }
            let thumbnail = await Task.detached(priority: .utility) { () -> CGImage? in
                guard let source = CGImageSourceCreateWithData(bytes as CFData, nil) else { return nil }
                return CGImageSourceCreateThumbnailAtIndex(source, 0, [
                    kCGImageSourceCreateThumbnailFromImageAlways: true,
                    kCGImageSourceShouldCacheImmediately: true,
                    kCGImageSourceThumbnailMaxPixelSize: 192,
                ] as CFDictionary)
            }.value
            if !Task.isCancelled { photo = thumbnail }
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}
