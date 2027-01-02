import XCTest

/// Instalar WHIDER en el iPhone con los pasos de su guía (js/ui/install.js) y usarla desde su icono como una persona.
/// Busca cada botón por el nombre que le da la guía: si Safari lo cambia de nombre o de sitio, la prueba falla.
final class Instalar: XCTestCase {
  let safari = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
  let inicio = XCUIApplication(bundleIdentifier: "com.apple.springboard")
  /// WHIDER: desde su icono o, en test9Safari, la pestaña de Safari
  var app = XCUIApplication(bundleIdentifier: "com.apple.webapp")
  let carpeta = ProcessInfo.processInfo.environment["CARPETA"] ?? "/tmp"
  /// Cuántas veces más se espera a cada cosa: en un Mac con Intel, el iPhone simulado va mucho más despacio
  let lento = Double(ProcessInfo.processInfo.environment["LENTO"] ?? "") ?? 1

  // Si algo falla se apunta y se sigue: así una sola pasada enseña todo lo que hay
  override func setUp() { continueAfterFailure = true }

  func direccion(_ cual: String) -> String { ProcessInfo.processInfo.environment[cual] ?? "" }
  func pausa(_ segundos: Double) { Thread.sleep(forTimeInterval: segundos * lento) }

  // MARK: - Mirar, y apuntar lo que se ve

  /// Lo que hay en pantalla: la foto y, en texto, todos sus elementos
  /// («falta»: lo que había al fallar, con el nombre de la prueba)
  func guarda(_ cual: String, _ a: XCUIApplication) {
    let que = cual == "falta" ? "falta-" + (name.split(separator: " ").last.map { String($0.dropLast()) } ?? "") : cual
    // Con el Mac de GitHub muy cargado, a Xcode se le puede acabar el tiempo haciendo la foto, y da la prueba por fallida. Que falte
    // una foto no dice nada de WHIDER: ese fallo (y solo si ocurre aquí dentro) no cuenta
    _ = XCTExpectFailure("la foto de " + que, options: .nonStrict()) {
      try? XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: carpeta + "/" + que + ".png"))
    }
    try? a.debugDescription.write(toFile: carpeta + "/" + que + ".txt", atomically: true, encoding: .utf8)
  }
  /// Algo que conviene saber, aunque no sea un fallo
  func nota(_ t: String) {
    let f = carpeta + "/notas.txt"
    let antes = (try? String(contentsOfFile: f, encoding: .utf8)) ?? ""
    try? (antes + t + "\n").write(toFile: f, atomically: true, encoding: .utf8)
  }
  func ve(_ a: XCUIApplication, _ nombre: String, _ segundos: Double = 5, _ como: String = "==") -> XCUIElement? {
    let e = a.descendants(matching: .any).matching(NSPredicate(format: "label " + como + " %@", nombre))
    let hasta = Date().addingTimeInterval(segundos * lento)
    var veces = 0
    repeat {
      let hay = e.allElementsBoundByIndex
      // (a lo que ya no está, o no tiene marco, no se le puede preguntar: Xcode da la prueba por fallida)
      if let x = hay.first(where: { $0.exists && !$0.frame.isEmpty && $0.isHittable }) { return x }
      // De la ventana de Safari que se abre encima de una app, Xcode dice que nada se puede tocar, y sí: basta con que esté
      let pantalla = inicio.frame
      if let x = hay.first(where: { $0.exists && !$0.frame.isEmpty && pantalla.contains(CGPoint(x: $0.frame.midX, y: $0.frame.midY)) }) {
        veces += 1
        if veces > 3 { return x }
      } else {
        veces = 0
      }
      usleep(300_000)
      // Con el Mac de GitHub muy cargado, cada mirada ha llegado a tardar varios segundos: si está, se termina de comprobar
    } while Date() < hasta || (1...3).contains(veces)
    return nil
  }
  /// Un toque en su centro
  func pulsa(_ x: XCUIElement) {
    let f = x.frame
    apunta("TOCA «\(x.label)» en \(Int(f.midX)),\(Int(f.midY))")
    if x.isHittable { x.tap() } else { x.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap() }
    apunta("tocado")
  }
  /// En el mismo registro que lo que le llega a la página (tests/mac/_toques.js) y con la misma hora: si no le llega, se ve
  func apunta(_ t: String) {
    guard let h = FileHandle(forWritingAtPath: carpeta + "/toques.log") else { return }
    let f = DateFormatter()
    f.dateFormat = "mm:ss.SSS"
    h.seekToEndOfFile()
    h.write((f.string(from: Date()) + " " + t + "\n").data(using: .utf8)!)
    h.closeFile()
  }
  /// Lo último de ese registro
  func ultimos(_ cuantos: Int) -> String {
    let t = (try? String(contentsOfFile: carpeta + "/toques.log", encoding: .utf8)) ?? ""
    return t.split(separator: "\n").suffix(cuantos).joined(separator: " ¦ ")
  }
  func toca(_ nombre: String, _ como: String = "==") {
    guard let x = ve(app, nombre, 15, como) else { return falta(nombre, como) }
    pulsa(x)
  }
  /// No se ve algo que tenía que estar. Puede ser de WHIDER, o que Xcode no vea la página: se apunta lo que distingue una cosa de
  /// la otra (si la página sigue viva, cuánto ve Xcode de ella y si vuelve a verla al tocar abajo, que cierra un menú)
  func falta(_ nombre: String, _ como: String) {
    let foto = "falta-" + nombre.folding(options: .diacriticInsensitive, locale: nil).replacingOccurrences(of: " ", with: "-")
    guarda(foto, app)
    let arbol = app.debugDescription.replacingOccurrences(of: "\n", with: " | ")
    nota("no se ve «\(nombre)»: app en estado \(app.state.rawValue) · \(viva()) · Xcode ve \(piezas().count) cosas · " + arbol.prefix(500))
    let luego = ve(app, nombre, 5, como) != nil
    if !luego {
      app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.95)).tap()
      pausa(2)
      nota("tras tocar abajo: \(viva()) · Xcode ve \(piezas().count) cosas")
      guarda(foto + "-tras-tocar-abajo", app)
    }
    XCTFail("no se ve «\(nombre)»" + (luego ? " (sale más tarde)" : ""))
  }
  /// La página avisa cada segundo de que sigue viva (tests/mac/_toques.js)
  func viva() -> String {
    guard let t = try? String(contentsOfFile: carpeta + "/toques.log.viva", encoding: .utf8), let ms = Double(t) else { return "la página no ha contestado nunca" }
    return "la página contestó hace " + String(format: "%.1f", Date().timeIntervalSince1970 - ms / 1000) + " s"
  }
  /// Un elemento de la pantalla: qué es, dónde está, su nombre y, en el resto, también lo que tiene escrito
  struct Pieza {
    let tipo: String
    let marco: CGRect
    let nombre: String
    let resto: String
  }
  static let linea = try! NSRegularExpression(
    pattern: "^\\s*(?:→)?\\s*(\\w+), 0x[0-9a-f]+, \\{\\{([-\\d.]+), ([-\\d.]+)\\}, \\{([-\\d.]+), ([-\\d.]+)\\}\\}(.*)$")
  static let etiqueta = try! NSRegularExpression(pattern: "label: '(.*?)'(?:, |$)")
  /// Todo lo que hay en la app, de una vez. Se saca del texto que da Xcode: app.snapshot() no enseña nada de una web instalada
  func piezas(_ a: XCUIApplication? = nil) -> [Pieza] { piezas(en: (a ?? app).debugDescription) }
  func piezas(en arbol: String) -> [Pieza] {
    func trozo(_ l: String, _ m: NSTextCheckingResult, _ i: Int) -> String {
      guard let r = Range(m.range(at: i), in: l) else { return "" }
      return String(l[r])
    }
    return arbol.components(separatedBy: "\n").compactMap { l -> Pieza? in
      guard let m = Instalar.linea.firstMatch(in: l, range: NSRange(l.startIndex..., in: l)) else { return nil }
      let n = (2...5).map { Double(trozo(l, m, $0)) ?? 0 }
      let resto = trozo(l, m, 6)
      let e = Instalar.etiqueta.firstMatch(in: resto, range: NSRange(resto.startIndex..., in: resto))
      let nombre = e.map { trozo(resto, $0, 1) } ?? ""
      return Pieza(tipo: trozo(l, m, 1), marco: CGRect(x: n[0], y: n[1], width: n[2], height: n[3]), nombre: nombre, resto: resto)
    }
  }
  /// Un texto de la app, también si es lo que hay escrito en un campo
  func escrito(_ t: String, _ segundos: Double = 10) -> Pieza? {
    let hasta = Date().addingTimeInterval(segundos * lento)
    repeat {
      if let x = piezas().last(where: { $0.resto.contains(t) && $0.marco.height > 0 }) { return x }
      usleep(500_000)
    } while Date() < hasta
    return nil
  }
  /// Lo último que ha medido la propia página (tests/mac/_toques.js), en puntos: si está el teclado, qué parte de ella se ve,
  /// y dónde quedan la barra del Cuaderno y la de abajo. Xcode no siempre ve el teclado de una web instalada
  struct Vista {
    var teclado = false
    var alto = 0
    var desde = 0
    var barra: [Int] = []
    var menu: [Int] = []
    var abajo: [Int] = []
    var texto = "no se sabe"
  }
  func vista() -> Vista {
    let log = (try? String(contentsOfFile: carpeta + "/toques.log", encoding: .utf8)) ?? ""
    guard let l = log.components(separatedBy: "\n").last(where: { $0.contains(" vista ") }) else { return Vista() }
    func numeros(_ patron: String) -> [Int] {
      guard let re = try? NSRegularExpression(pattern: patron), let m = re.firstMatch(in: l, range: NSRange(l.startIndex..., in: l)) else { return [] }
      return (1..<m.numberOfRanges).compactMap { i in Range(m.range(at: i), in: l).flatMap { Int(l[$0]) } }
    }
    let ve = numeros("se ve (\\d+) desde (-?\\d+)")
    var v = Vista()
    v.teclado = l.contains("teclado sí")
    if ve.count == 2 { v.alto = ve[0]; v.desde = ve[1] }
    v.barra = numeros("barra (-?\\d+)-(-?\\d+)")
    v.menu = numeros("menú (-?\\d+)-(-?\\d+)")
    v.abajo = numeros("abajo (-?\\d+)-(-?\\d+)")
    v.texto = l.components(separatedBy: " · ").dropFirst().joined(separator: " · ")
    return v
  }
  /// La primera vez, Safari tapa la página con un consejo suyo (dice dónde está ahora «Compartir»): se cierra, como haría cualquiera
  func sinConsejo(_ segundos: Double) {
    let x = safari.buttons["xmark.circle.fill"].firstMatch
    if x.waitForExistence(timeout: segundos * lento) {
      guarda("1-consejo", safari)
      x.tap()
      pausa(1)
    }
  }
  /// Recién abierto Safari, con el Mac muy cargado, Xcode puede dar las medidas de todo él a un tercio (la página, de 134 puntos en
  /// un iPhone de 402) y no encontrar sus botones donde están. No es de la página: al abrir Safari otra vez, las da bien
  var encogido: Bool {
    let pagina = safari.webViews.firstMatch
    return pagina.exists && pagina.frame.width > 0 && pagina.frame.width < inicio.frame.width / 2
  }
  /// Entonces, además, toca donde no es: si algo falla así, el fallo lo dice, y la prueba se repite (tests/mac/iphone.js)
  var mirando = false
  override func record(_ issue: XCTIssue) {
    var fallo = issue
    if !mirando && safari.state == .runningForeground {
      mirando = true
      if encogido { fallo.compactDescription += " (Xcode mide Safari a un tercio de su tamaño)" }
      mirando = false
    }
    super.record(fallo)
  }
  /// ¿Está el teclado en la pantalla? Se le da un momento, para que termine de salir o de irse
  /// (con el Mac de GitHub muy cargado, y el cursor ya puesto, ha llegado a tardar 22 segundos: se espera de sobra, se sigue en
  /// cuanto está y, si ha tardado, se dice)
  func hayTeclado(_ segundos: Double = 45) -> Bool {
    let desde = Date()
    repeat {
      pausa(1)
      if vista().teclado {
        let tarda = Int(Date().timeIntervalSince(desde))
        if tarda > 10 { nota("el teclado ha tardado \(tarda) segundos en salir") }
        return true
      }
    } while Date().timeIntervalSince(desde) < segundos * lento
    return false
  }
  /// Cómo se ve WHIDER recién abierta: con su barra de abajo y sin teclado (lo que mide la página puede tardar en llegar)
  func recienAbierta() -> Vista {
    pausa(2)
    for _ in 0..<16 where vista().abajo.isEmpty { pausa(0.5) }
    return vista()
  }
  /// Al irse el teclado, la página vuelve a su sitio (a Safari se le puede quedar desplazada, o más corta)
  func enSuSitio(_ antes: Vista, _ cuando: String) {
    pausa(2)
    for _ in 0..<12 where vista().teclado || vista().desde != 0 || vista().abajo != antes.abajo { pausa(0.5) }
    let ahora = vista()
    nota(cuando + ": " + ahora.texto)
    XCTAssertFalse(ahora.teclado, cuando + ", sigue el teclado")
    XCTAssertEqual(ahora.desde, 0, cuando + ", la página se queda desplazada")
    XCTAssertEqual(ahora.abajo, antes.abajo, cuando + ", la barra de abajo no vuelve a su sitio")
  }
  /// Con el teclado abierto en una página del Cuaderno: su barra, justo encima del teclado, y la línea que se escribe, a la vista.
  /// Las medidas de la página empiezan en lo primero que se ve de ella, que en la pantalla está bajo la hora y la batería
  func barraEnSuSitio(_ linea: Pieza, _ donde: String) {
    let v = vista()
    let hay = piezas()
    guard v.barra.count == 2, let boton = hay.last(where: { $0.nombre == "Ocultar el teclado" }) else { return XCTFail(donde + ": no se ve la barra del Cuaderno sobre el teclado") }
    nota(donde + ", con el teclado: " + v.texto + " · última línea \(linea.marco) · «Ocultar el teclado» \(boton.marco)")
    XCTAssertEqual(Double(v.barra[1]), Double(v.alto), accuracy: 2, donde + ": la barra del Cuaderno no queda justo encima del teclado")
    XCTAssertLessThanOrEqual(boton.marco.maxY, arriba + CGFloat(v.alto) + 1, donde + ": el teclado tapa la barra del Cuaderno")
    XCTAssertLessThanOrEqual(linea.marco.maxY, boton.marco.minY, donde + ": la barra del Cuaderno tapa la línea que se escribe")
    XCTAssertGreaterThan(linea.marco.minY, 0, donde + ": la línea que se escribe queda fuera de la pantalla")
  }
  /// Con el teclado abierto, una ventana queda entera por encima de él: su título, el campo y el botón (girado, basta el campo).
  /// iOS no siempre sube la página para que se vea el campo, así que la coloca WHIDER (js/ui/layout.js)
  func ventanaEnSuSitio(_ nombre: String, _ boton: String, _ donde: String, soloCampo: Bool = false) {
    let v = vista()
    let hay = piezas()
    let fin = arriba + CGFloat(v.alto)
    let campo = hay.last(where: { ($0.tipo == "TextField" || $0.tipo == "TextView") && $0.nombre == nombre && $0.marco.height > 0 })
    let titulo = hay.last(where: { $0.tipo == "StaticText" && $0.nombre == nombre && $0.marco.height > 0 })
    let abajo = hay.last(where: { $0.tipo == "Button" && $0.nombre == boton && $0.marco.height > 0 })
    let partes: [(String, Pieza?)] = [("el campo", campo), ("el título", titulo), ("el botón", abajo)]
    let cual: String = donde + ", «" + nombre + "»"
    var sitios: [String] = []
    for (que, pieza) in partes {
      if let x = pieza { sitios.append(que + " \(x.marco)") } else { sitios.append(que + " no está") }
    }
    nota(cual + " con el teclado: " + v.texto + " · se ve de \(arriba) a \(fin) · " + sitios.joined(separator: " · "))
    for (que, pieza) in partes.prefix(soloCampo ? 1 : 3) {
      guard let x = pieza else { XCTFail(cual + ": no se ve " + que); continue }
      XCTAssertLessThanOrEqual(x.marco.maxY, fin + 1, cual + ": el teclado tapa " + que)
      XCTAssertGreaterThanOrEqual(x.marco.minY, arriba - 1, cual + ": " + que + " se sale por arriba")
    }
  }
  /// Dónde empieza la página en la pantalla: con el iPhone de pie, bajo la hora y la batería (el iPhone 16 las tiene más arriba)
  var arriba: CGFloat { app.frame.width > app.frame.height ? 0 : app.frame.height < 860 ? 59 : 62 }
  /// Las cuatro secciones de la barra de abajo, para quien usa VoiceOver: cada una en su sitio y ninguna encima de otra
  func seccionesEnSuSitio(_ donde: String) {
    let hay = piezas()
    let alto = app.frame.height
    var s: [Pieza] = []
    for n in ["Inicio", "Tareas", "Calendario", "Cuaderno"] {
      if let x = hay.last(where: { $0.tipo == "Button" && $0.nombre.hasSuffix(n) && $0.marco.minY > alto * 0.6 }) { s.append(x) }
    }
    nota(donde + ", las secciones: " + s.map { $0.nombre + " \($0.marco)" }.joined(separator: " · "))
    XCTAssertEqual(s.count, 4, donde + ": faltan secciones en la barra de abajo")
    for (a, b) in zip(s, s.dropFirst()) {
      XCTAssertLessThanOrEqual(a.marco.maxX, b.marco.minX + 1, donde + ": «\(a.nombre)» queda encima de «\(b.nombre)»")
    }
  }
  /// El Intro del teclado de la pantalla, con el dedo
  func intro() {
    app.coordinate(withNormalizedOffset: CGVector(dx: 0.865, dy: 0.886)).tap()
    usleep(600_000)
  }
  /// Lo que la app deja en un campo tiene que poder escribirse sin tocarlo otra vez. Safari solo saca el teclado si el cursor
  /// entra durante el propio toque; si no ha salido, se toca el campo para seguir con la prueba
  func entra(_ nombre: String, _ alPulsar: String) {
    if hayTeclado() { return }
    XCTFail("al pulsar " + alPulsar + " no sale el teclado: hay que tocar además el campo")
    for q in [app.textFields, app.textViews] {
      let x = q.matching(NSPredicate(format: "label == %@", nombre)).allElementsBoundByIndex.first(where: { $0.isHittable })
      if let x = x {
        x.tap()
        if hayTeclado() { return }
      }
    }
    guarda("falta", app)
    XCTFail("no se puede escribir en «\(nombre)»")
  }

  // MARK: - La regla del teclado

  /// Una página con dos botones que ponen el cursor en un campo: uno durante el toque y otro un momento después. Que con el
  /// segundo salga el teclado depende de iOS: por eso WHIDER lo pone siempre durante el toque (U.focusLater, js/core/util.js)
  func test0Teclado() throws {
    safari.launch()
    safari.open(URL(string: direccion("CONTROL"))!)
    guard safari.buttons["En el toque"].waitForExistence(timeout: 90 * lento) else { return XCTFail("no se abre la página de control") }
    sinConsejo(20)
    var sale: [String: Bool] = [:]
    for b in ["Después", "En el toque"] {
      pulsa(safari.buttons[b].firstMatch)
      sale[b] = b == "Después" ? hayTeclado(10) : hayTeclado()
      quitaTeclado()
    }
    nota("teclado al poner el cursor durante el toque: \(sale["En el toque"]!) · un momento después: \(sale["Después"]!)")
    XCTAssertTrue(sale["En el toque"]!, "ni durante el toque sale el teclado")
    guarda("0-foco", safari)
  }
  /// En esa página: fuera el cursor, y a esperar a que el teclado se haya ido
  func quitaTeclado() {
    pulsa(safari.buttons["Quitar"].firstMatch)
    pausa(2)
    for _ in 0..<40 where vista().teclado { pausa(0.5) }
  }
  /// Un experimento, solo si se pide: el cursor, durante el toque, muchas veces seguidas, con el Mac libre y con el Mac lento. ¿Sale
  /// siempre el teclado, y cuánto tarda? Lo dice la propia página. Con iOS 26.5, en tres iPhone simulados: sale 230 de 230 veces; casi
  /// siempre en menos de un segundo, pero una vez en 4,2 con el Mac libre
  func test0Teclados() throws {
    safari.launch()
    safari.open(URL(string: direccion("CONTROL"))!)
    guard safari.buttons["En el toque"].waitForExistence(timeout: 90 * lento) else { return XCTFail("no se abre la página de control") }
    sinConsejo(20)
    let partes: [Double] = [0, 0.6, 0, 0.75]
    let hasta = Date().addingTimeInterval(8 * 60)
    var vuelta = 0
    while Date() < hasta {
      let parte = partes[vuelta / 5 % partes.count]
      vuelta += 1
      let ocupados = ocupa(parte)
      apunta("caso \(parte == 0 ? "Mac libre" : "Mac al \(Int(100 - parte * 100)) %")")
      pulsa(safari.buttons["En el toque"].firstMatch)
      if !hayTeclado() { guarda("sin-teclado", safari) }
      ocupados.forEach { $0.cancel() }
      apunta("caso -")
      quitaTeclado()
    }
  }

  /// Un toque, un clic. El primero es el que más hace (deja sonar a la app y prepara «Atrás») y no se puede perder. Si se
  /// pierde, se repite sin una cosa y sin la otra, para saber cuál es
  func test0Toques() throws {
    safari.launch()
    func hacenFalta(_ sin: String) -> Int {
      safari.open(URL(string: direccion("WEB") + "?sin=" + sin)!)
      sinConsejo(sin == "nada" ? 20 : 5)
      guard ve(safari, "Continuar", 60) != nil else { guarda("falta", safari); XCTFail("no sale la presentación"); return 0 }
      pausa(2)
      sinConsejo(1) // a veces sale tarde: el toque solo lo quitaría a él
      for i in 1...3 {
        let x = ve(safari, "Continuar")
        let antes = comoEsta()
        if let x = x { pulsa(x) }
        if ve(safari, "Tu perfil", 6) != nil { return i }
        if i == 1 && sin == "nada" { perdido(antes, "al-primer-toque", "el primer toque") }
      }
      guarda("falta-primer-toque", safari)
      return 0
    }
    let con = hacenFalta("nada")
    nota("toques que hacen falta para pasar de pantalla: \(con)")
    XCTAssertEqual(con, 1, "el primer toque se pierde (0: ninguno de tres hace nada)")
    if con != 1 { nota("sin el sonido: \(hacenFalta("sonido")) · sin el historial: \(hacenFalta("historial"))") }
  }

  /// Un experimento, solo si se pide: ¿qué toques pierde Safari si la página cambia mientras el dedo está puesto? En una página que
  /// solo hace eso (tests/mac/_toques.js). Con iOS 18 y 26, todos, aunque lo que cambie sea otro botón o esté tapado; con textos, no
  func test0Cambios() throws {
    safari.launch()
    safari.open(URL(string: direccion("CAMBIOS"))!)
    guard safari.buttons["Nada"].waitForExistence(timeout: 90 * lento) else { return XCTFail("no se abre la página de los cambios") }
    sinConsejo(20)
    for caso in ["Nada", "El mismo", "El mismo al soltar", "Los demás", "Los demás al soltar", "Los textos", "Lo tapado", "Se enseña"] {
      guard let x = ve(safari, caso, 5) else { nota("no se ve «\(caso)»"); continue }
      let f = x.frame
      let sitio = safari.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: f.midX, dy: f.midY))
      for _ in 0..<5 {
        sitio.press(forDuration: 0.12)
        usleep(900_000)
      }
    }
    pausa(2)
    guarda("0-cambios", safari)
  }

  /// Otro experimento, solo si se pide: ¿se pierde alguna vez el toque en «Abrir WHIDER» de la portada? Se abre y se toca muchas
  /// veces, al poco de verse y más tarde, con Safari recién abierto o no. En la mitad, la portada no cuenta qué le llega
  func test0Portada() throws {
    safari.launch()
    safari.open(URL(string: direccion("PORTADA"))!)
    sinConsejo(20)
    var van = 0
    var perdidos: [String] = []
    for espera in [0, 0.5, 1, 2, 5, 10, 20] {
      for (nueva, sin) in [(false, ""), (true, ""), (false, "?sin=registro"), (true, "?sin=registro")] {
        if nueva {
          safari.terminate()
          safari.launch()
        }
        safari.open(URL(string: direccion("PORTADA") + sin)!)
        let caso = "a los \(espera) s" + (nueva ? ", Safari recién abierto" : "") + (sin.isEmpty ? "" : ", sin registro")
        // Se busca y se toca como en test9Safari: con la página aún en blanco, Xcode puede dar antes otro enlace con ese nombre, de
        // mucho más abajo, y «ve» solo da el que está en la pantalla. Tras esperar se busca otra vez, por si se ha movido
        guard ve(safari, "Abrir WHIDER", 60) != nil else { nota("portada, \(caso): no se ve «Abrir WHIDER»"); continue }
        usleep(UInt32(espera * 1_000_000))
        guard let abrir = ve(safari, "Abrir WHIDER", 10) else { nota("portada, \(caso): deja de verse «Abrir WHIDER»"); continue }
        let foto = XCUIScreen.main.screenshot()
        van += 1
        apunta("caso \(van): \(caso)" + (safari.buttons["Omitir"].exists ? " · ya había un «Omitir»" : ""))
        pulsa(abrir)
        if safari.buttons["Omitir"].firstMatch.waitForExistence(timeout: 15 * lento) { continue }
        perdidos.append(caso)
        nota("portada, toque \(van) (\(caso)): no abre WHIDER")
        // Lo de antes del toque, por si había algo encima, y lo de después
        try? foto.pngRepresentation.write(to: URL(fileURLWithPath: carpeta + "/falta-portada-\(van)-antes.png"))
        try? ("antes del toque, " + caso).write(toFile: carpeta + "/falta-portada-\(van)-antes.txt", atomically: true, encoding: .utf8)
        guarda("falta-portada-\(van)", safari)
      }
    }
    nota("portada: \(van) toques, \(perdidos.count) sin abrir WHIDER")
    XCTAssertTrue(perdidos.isEmpty, "de \(van) toques en «Abrir WHIDER», no abren la app: " + perdidos.joined(separator: " · "))
  }

  /// Otro más, solo si se pide: los toques que el iPhone anula o pierde con el Mac muy cargado son casi siempre el primero. Aquí Safari
  /// se abre de nuevo cada vez y se dan dos toques seguidos, con el Mac libre o frenado a propósito: en la app, en la app sin sonido,
  /// en una página que no es de WHIDER y en esa misma preparando el sonido al poner el dedo. Con ?como=quieta, los clics no hacen nada
  func test0Primero() throws {
    primeros(
      [
        ("WEB", "Tu cuenta y tus ajustes", "", "la app"), ("QUIETA", "Un botón", "", "otra web"),
        ("WEB", "Tu cuenta y tus ajustes", "&sin=sonido", "la app sin sonido"),
        ("QUIETA", "Un botón", "&con=sonido", "otra web que prepara el sonido al tocarla"),
      ], [0.85, 0, 0.85, 0.9])
  }
  /// Y otro: ese primer toque, con la página abierta desde hace 20 segundos, lo que otras pruebas esperan al consejo de Safari. Así
  /// eran tres de los que ha anulado el iPhone, y en test0Primero se toca a los dos segundos. En la presentación y en otra web (sin
  /// ?como=quieta, que da la presentación por vista: las dos páginas comparten lo guardado). Medido el 2 de enero de 2027 en cuatro
  /// iPhone simulados: es un clic 35 de 37 veces en la presentación (uno anulado y uno que no llegó a la página) y 50 de 51 en la
  /// otra web (uno anulado), sin nada de Safari encima. Así que no es de WHIDER: lo mira toques.anulado (tests/mac/_toques.js)
  func test0Espera() throws {
    let casos = [("WEB", "Continuar", "?sin=nada", "la presentación"), ("QUIETA", "Un botón", "?sin=nada", "otra web")]
    let hasta = Date().addingTimeInterval(20 * 60)
    var vuelta = 0
    while Date() < hasta {
      let (cual, que, mas, pagina) = casos[vuelta % casos.count]
      let parte = [0, 0.6, 0, 0.75][vuelta / casos.count % 4]
      vuelta += 1
      safari.terminate()
      safari.launch()
      safari.open(URL(string: direccion(cual) + mas)!)
      sinConsejo(20)
      guard let x = ve(safari, que, 60) else { nota("\(pagina): no se ve «\(que)»"); guarda("falta-\(vuelta)", safari); continue }
      pausa(2)
      let antes = comoEsta()
      let ocupados = ocupa(parte)
      usleep(500_000)
      apunta("caso \(pagina), \(parte == 0 ? "Mac libre" : "Mac al \(Int(100 - parte * 100)) %"), el primero")
      pulsa(x)
      let limite = Date().addingTimeInterval(6)
      while Date() < limite && !desdeElCaso().contains(" click ") { usleep(300_000) }
      if !desdeElCaso().contains(" click ") { perdido(antes, "\(vuelta)", "\(pagina), vuelta \(vuelta)") }
      ocupados.forEach { $0.cancel() }
      if parte > 0 { usleep(2_500_000) }
      apunta("caso -")
    }
    nota("Safari abierto de nuevo \(vuelta) veces")
    guarda("0-espera", safari)
  }
  /// Y uno más: Safari, en un iPhone recién creado, tapa la página con un consejo suyo. ¿Cuándo sale, y qué le llega a la página del
  /// toque que lo quita? En una que no es de WHIDER, y cada vez en otro iPhone: el consejo solo sale una vez. Salió en uno de cuatro, a
  /// los 2 segundos: el toque lo cerró y la página vio el dedo, pero no el clic. Sin él en la pantalla, 11 de 11 toques fueron un clic
  func test0Consejo() throws {
    safari.launch()
    safari.open(URL(string: direccion("QUIETA") + "?sin=nada")!)
    guard let x = ve(safari, "Un botón", 90) else { guarda("falta", safari); return XCTFail("no se abre la página") }
    let consejo = safari.buttons["xmark.circle.fill"].firstMatch
    let desde = Date()
    let sale = consejo.waitForExistence(timeout: 120)
    nota("el consejo de Safari: " + (sale ? "sale a los \(Int(Date().timeIntervalSince(desde))) segundos" : "no sale en dos minutos"))
    pausa(1)
    for toque in ["primero", "segundo", "tercero"] {
      let antes = comoEsta()
      apunta("caso \(consejo.exists ? "con" : "sin") el consejo en la pantalla, el \(toque)")
      pulsa(x)
      usleep(3_000_000)
      if !desdeElCaso().contains(" click ") { perdido(antes, "consejo-" + toque, "el " + toque) }
      apunta("caso -")
    }
  }
  /// Cómo estaba la pantalla justo antes de un toque
  struct Antes {
    let foto: XCUIScreenshot
    let arbol: String
  }
  func comoEsta() -> Antes { Antes(foto: XCUIScreen.main.screenshot(), arbol: safari.debugDescription) }
  /// Un toque que no ha hecho nada: la pantalla de antes y la de después, y lo que había y ya no está. Si el toque ha cerrado algo de
  /// Safari que estaba encima (un consejo, una ventana), es eso
  func perdido(_ antes: Antes, _ cual: String, _ que: String) {
    try? antes.foto.pngRepresentation.write(to: URL(fileURLWithPath: carpeta + "/falta-\(cual)-antes.png"))
    try? antes.arbol.write(toFile: carpeta + "/falta-\(cual)-antes.txt", atomically: true, encoding: .utf8)
    guarda("falta-\(cual)", safari)
    func nombres(_ l: [Pieza]) -> [String] { l.filter { $0.marco.height > 0 && !$0.nombre.isEmpty }.map { $0.tipo + " " + $0.nombre } }
    let habia = nombres(piezas(en: antes.arbol)), hay = Set(nombres(piezas(safari)))
    let yaNo = habia.filter { !hay.contains($0) }
    nota(que + ", no es un clic. Había y ya no está: " + (yaNo.isEmpty ? "nada" : String(yaNo.joined(separator: ", ").prefix(300))))
  }
  /// Lo que hay en el registro desde la última línea «caso …»
  func desdeElCaso() -> String {
    let t = (try? String(contentsOfFile: carpeta + "/toques.log", encoding: .utf8)) ?? ""
    return t.components(separatedBy: " caso ").last ?? ""
  }
  /// Un enlace, en la portada y en otra web, con su vista previa (la que Safari enseña al mantenerlo pulsado) y sin ella
  let enlaces = [
    ("PORTADA", "Abrir WHIDER", "", "la portada"), ("PORTADA", "Abrir WHIDER", "&sin=previa", "la portada sin vista previa"),
    ("QUIETA", "Un enlace", "", "otra web"), ("QUIETA", "Un enlace", "&sin=previa", "otra web sin vista previa"),
  ]
  /// Lo mismo que test0Primero, en un enlace
  func test0PrimerEnlace() throws { primeros(enlaces, [0.6, 0.75, 0, 0.85]) }
  /// Muchos toques cortos seguidos en un enlace: ¿se pierde alguno? En la portada y en otra web; y también sin que Safari espere un
  /// segundo toque, el de ampliar
  func test0Seguidos() throws {
    primeros(
      [
        ("PORTADA", "Abrir WHIDER", "", "la portada"), ("PORTADA", "Abrir WHIDER", "&con=directo", "la portada directa"),
        ("QUIETA", "Un enlace", "&sin=todo", "otra web"), ("QUIETA", "Un enlace", "&sin=todo&con=directo", "otra web directa"),
      ], [0, 0.6, 0, 0.75], ["el primero", "el segundo"] + Array(repeating: "los demás", count: 10))
  }
  /// Si el dedo tarda en levantarse de un enlace, Safari le quita el toque a la página a los 160 ms y a los 400 o 500 enseña su vista
  /// previa. Sin ella, elige su texto (a partir de 500 ms, y la vez siguiente desde los 200) o lo arrastra (a partir de 650), y
  /// tampoco hay clic. Los botones de la web no tienen ninguna de las tres cosas, ni la foto del perfil su menú: con toques cada vez
  /// más largos y el Mac libre, tienen que responder siempre
  func test0Enlace() throws {
    let casos = [
      ("PORTADA", "Abrir WHIDER", "", "la portada"), ("WEB", "Tu cuenta y tus ajustes", "&con=foto", "la foto del perfil"),
      ("INVITACION", "Abrir WHIDER", "&c=WH-ABC123&k=clave&t=f&n=Ana", "una invitación"),
      ("CUENTA", "Abrir WHIDER", "", "la página de la cuenta"),
      ("PORTADA", "¿WHIDER es gratis?", "#ayuda", "una pregunta de la ayuda"),
    ]
    let hasta = Date().addingTimeInterval(7 * 60)
    var vuelta = 0
    safari.launch()
    while Date() < hasta {
      let (cual, que, mas, pagina) = casos[vuelta % casos.count]
      vuelta += 1
      safari.open(URL(string: direccion(cual) + "?como=quieta" + mas)!)
      if vuelta == 1 { sinConsejo(20) }
      guard let x = ve(safari, que, 60) else { nota("\(pagina): no se ve «\(que)»"); guarda("falta", safari); continue }
      pausa(2)
      let f = x.frame
      let sitio = safari.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: f.midX, dy: f.midY))
      for cuanto in [0.0, 0.2, 0.3, 0.4, 0.5, 0.65, 0.9, 1.3, 0.2, 0.3, 0.4, 0.5, 0.65, 0.9, 1.3] {
        apunta("caso \(pagina), \(cuanto == 0 ? "un toque" : "\(Int((cuanto * 1000).rounded())) ms")")
        if cuanto == 0 { sitio.tap() } else { sitio.press(forDuration: cuanto) }
        usleep(1_100_000)
      }
      if vuelta <= casos.count { guarda("0-enlace-\(vuelta)", safari) }
    }
    nota("páginas abiertas: \(vuelta)")
  }
  func primeros(
    _ casos: [(String, String, String, String)], _ partes: [Double], _ toques: [String] = ["el primero", "el segundo"]
  ) {
    let hasta = Date().addingTimeInterval(11 * 60)
    var vuelta = 0
    while Date() < hasta && vuelta < 64 {
      let (cual, que, mas, pagina) = casos[vuelta % casos.count]
      let parte = partes[vuelta / casos.count % partes.count]
      vuelta += 1
      safari.terminate()
      safari.launch()
      safari.open(URL(string: direccion(cual) + "?como=quieta" + mas)!)
      if vuelta == 1 { sinConsejo(20) }
      guard let x = ve(safari, que, 60) else { nota("\(pagina): no se ve «\(que)»"); continue }
      pausa(2)
      let f = x.frame
      let sitio = safari.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: f.midX, dy: f.midY))
      let ocupados = ocupa(parte)
      usleep(500_000)
      for toque in toques {
        apunta("caso \(pagina), \(parte == 0 ? "Mac libre" : "Mac al \(Int(100 - parte * 100)) %"), \(toque)")
        sitio.tap()
        usleep(parte == 0 ? 1_200_000 : 2_500_000)
      }
      ocupados.forEach { $0.cancel() }
      // Que a la página le dé tiempo a contar lo que le ha llegado
      if parte > 0 { usleep(2_500_000) }
    }
    pausa(2)
    nota("Safari abierto de nuevo \(vuelta) veces")
    guarda("0-primero", safari)
  }
  /// Un hilo por procesador que lo tiene ocupado esa parte del tiempo, por delante de todo lo demás: el Mac entero va más lento, como
  /// cuando a los de GitHub les quitan el procesador. (Hilos que solo hacen cuentas no lo frenan: la pantalla pasa por delante)
  func ocupa(_ parte: Double) -> [Thread] {
    guard parte > 0 else { return [] }
    var reloj = mach_timebase_info_data_t()
    mach_timebase_info(&reloj)
    let cada = UInt64(50_000_000) * UInt64(reloj.denom) / UInt64(reloj.numer)
    let trabaja = UInt64(Double(cada) * parte)
    return (0..<ProcessInfo.processInfo.activeProcessorCount).map { _ in
      let t = Thread {
        var p = thread_time_constraint_policy_data_t(
          period: UInt32(cada), computation: UInt32(trabaja), constraint: UInt32(cada), preemptible: 1)
        let n = MemoryLayout<thread_time_constraint_policy_data_t>.size / MemoryLayout<integer_t>.size
        _ = withUnsafeMutablePointer(to: &p) {
          $0.withMemoryRebound(to: integer_t.self, capacity: n) {
            thread_policy_set(
              pthread_mach_thread_np(pthread_self()), thread_policy_flavor_t(THREAD_TIME_CONSTRAINT_POLICY), $0,
              mach_msg_type_number_t(n))
          }
        }
        while !Thread.current.isCancelled {
          let empieza = mach_absolute_time()
          while mach_absolute_time() < empieza + trabaja {}
          mach_wait_until(empieza + cada)
        }
      }
      t.start()
      return t
    }
  }

  // MARK: - Instalarla

  /// Los iconos con ese nombre. Si una prueba se repite ya está el de la primera vez, quizá con la sesión puesta: el de ahora es
  /// el último
  func iconos(_ nombre: String) -> XCUIElementQuery { inicio.icons.matching(identifier: nombre) }

  /// Los pasos de la guía, desde una dirección en Safari hasta su icono en la pantalla de inicio. seVe: algo de su primera pantalla.
  /// Al iPhone simulado, recién encendido, a veces se le queda a medio cargar la ventana de añadirla: entonces se empieza otra vez
  func instala(_ direccion: String, seVe: String, icono: String, otraVez: Bool = true) -> Bool {
    func falta(_ que: String) -> Bool { guarda("falta", safari); XCTFail(que); return false }
    func otra(_ que: String) -> Bool {
      nota(que + ": se empieza otra vez")
      safari.terminate()
      pausa(3)
      return instala(direccion, seVe: seVe, icono: icono, otraVez: false)
    }
    XCUIDevice.shared.press(.home)
    pausa(1)
    let habia = iconos(icono).count
    safari.launch()
    safari.open(URL(string: direccion)!)
    guard safari.webViews.firstMatch.waitForExistence(timeout: 90 * lento) else { return falta("Safari no abre la página") }
    sinConsejo(20)
    if ve(safari, seVe, 60) == nil {
      // La web de la prueba está en este mismo Mac: muy cargado, a veces no le contesta a Safari a tiempo
      if otraVez && ve(safari, "Safari no * abrir la página*", 1, "LIKE") != nil { return otra("Safari no llega a la web de la prueba") }
      return falta("no se ve «\(seVe)»")
    }
    guarda("1-safari", safari)

    // «Pulsa Compartir. Si no lo ves, está en el menú que hay junto a la dirección»
    if ve(safari, "Compartir", 3) == nil {
      sinConsejo(2) // a veces sale tarde, y tapa los botones
      let alto = safari.frame.height
      var menus: [XCUIElement] = []
      for _ in 0..<6 {
        menus = safari.buttons.allElementsBoundByIndex.filter { b in
          b.isHittable && (b.frame.midY > alto * 0.85 || b.frame.midY < alto * 0.15)
            && b.label.range(of: "más|menú|página|more|menu|page", options: [.regularExpression, .caseInsensitive]) != nil
        }
        if !menus.isEmpty { break }
        // Recién abierto y con el Mac muy cargado, Safari tarda en dejar tocar sus botones
        sinConsejo(3)
        pausa(2)
      }
      nota("botones junto a la dirección: " + menus.map { $0.label }.joined(separator: ", "))
      for b in menus + menus {
        sinConsejo(2) // o justo ahora: el toque solo lo quitaría a él
        b.tap()
        if ve(safari, "Compartir", 8) != nil { break }
        guarda("1-menu-equivocado", safari)
        safari.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.2)).tap()
        pausa(1)
      }
      guarda("2-menu", safari)
    }
    guard let compartir = ve(safari, "Compartir") else {
      return otraVez && encogido ? otra("Xcode mide Safari a un tercio de su tamaño") : falta("no se ve «Compartir»")
    }
    pulsa(compartir)
    pausa(3)
    guarda("3-compartir", safari)

    // «Elige «Añadir a pantalla de inicio». Si no lo ves, pulsa «Ver más» o desliza la lista hacia arriba»
    let nombre = "Añadir a pantalla de inicio"
    if ve(safari, nombre, 2) == nil, let mas = ve(safari, "Ver más", 2) {
      pulsa(mas)
      pausa(2)
      guarda("4-ver-mas", safari)
    }
    for _ in 0..<4 where ve(safari, nombre, 2) == nil { safari.swipeUp() }
    guarda("5-lista", safari)
    guard let anadir = ve(safari, nombre) else { return otraVez ? otra("no sale «\(nombre)»") : falta("no se ve «\(nombre)»") }
    pulsa(anadir)
    // El botón se puede pulsar cuando Safari ya tiene el nombre y el icono de la app
    let si = safari.buttons["Añadir"].firstMatch
    let hasta = Date().addingTimeInterval(40 * lento)
    while !(si.exists && si.isEnabled) && Date() < hasta { usleep(500_000) }
    guarda("6-anadir", safari)
    guard si.exists && si.isEnabled else { return otraVez ? otra("la ventana de añadirla no acaba de cargar") : falta("no se puede pulsar «Añadir»") }
    si.tap()

    // «Abre WHIDER desde su icono»
    let sale = Date().addingTimeInterval(30 * lento)
    while iconos(icono).count <= habia && Date() < sale { usleep(500_000) }
    guard iconos(icono).count > habia else {
      guarda("7-inicio", inicio)
      return falta("no sale el icono de \(icono)")
    }
    pausa(2)
    guarda("7-inicio", inicio)
    return true
  }

  func test1Instalar() throws {
    guard instala(direccion("WEB"), seVe: "Omitir", icono: "WHIDER") else { return }
    abre()
    guarda("8-app", app)
    omite()
    let campo = app.textFields["Nueva tarea para hoy"].firstMatch
    guard campo.waitForExistence(timeout: 20 * lento) else { guarda("falta", app); return XCTFail("no se ve el campo de Inicio") }
    campo.tap()
    pausa(1)
    guarda("9-teclado", app)
    app.typeText("Regar las plantas\n")
    XCTAssertNotNil(ve(app, "Regar las plantas", 10), "la tarea no sale en la lista")
    guarda("10-tarea", app)
    XCTAssertTrue(hayTeclado(), "al añadir con Intro se cierra el teclado: no se puede seguir con la siguiente")
    pausa(2)
    vuelve()
    XCTAssertNotNil(ve(app, "Regar las plantas", 30), "al volver a abrirla no está la tarea")
  }

  /// Cierra la presentación. Un toque tiene que bastar; si no, se sigue para poder probar lo demás
  func omite() {
    for i in 1...4 {
      guard let omitir = ve(app, "Omitir", i == 1 ? 30 : 4) else {
        if i == 1 { nota("la app se abre sin la presentación, o no se deja tocar «Omitir»") }
        return
      }
      if i == 2 { XCTFail("«Omitir» no responde al primer toque") }
      pulsa(omitir)
      pausa(2)
    }
  }
  /// Desde su icono, hasta que se puede tocar algo. Con conCarga: false, una página que no cuenta cuándo está lista
  func abre(_ nombre: String = "WHIDER", conCarga: Bool = true) {
    XCUIDevice.shared.press(.home)
    pausa(1)
    let hay = iconos(nombre)
    XCTAssertTrue(hay.firstMatch.waitForExistence(timeout: 10 * lento), "no está el icono")
    let cuantos = hay.count
    let icono = cuantos > 1 ? hay.element(boundBy: cuantos - 1) : hay.firstMatch
    // En otra página del inicio, preguntar si se puede tocar ya da la prueba por fallida: se mira dónde está
    for _ in 0..<3 where !enPantalla(icono) {
      inicio.swipeLeft()
      pausa(1)
    }
    let desde = Date()
    apunta("TOCA el icono de \(nombre)")
    icono.tap()
    // Abrirla es cosa del iPhone. Con el Mac de GitHub muy cargado ha llegado a tardar 106 segundos; en cuanto se abre, se sigue
    XCTAssertTrue(app.wait(for: .runningForeground, timeout: 150 * lento), "no se abre como una app")
    let tarda = Date().timeIntervalSince(desde)
    apunta(String(format: "abierta, tras %.1f s", tarda))
    if tarda > 30 * lento { nota(String(format: "el iPhone tarda %.0f s en abrir \(nombre)", tarda)) }
    // La pantalla de carga tapa la app, y Xcode ya ve lo que hay debajo: un toque antes de que se vaya no le llega a nadie
    guard conCarga else { return }
    // (con el Mac de GitHub muy cargado ha llegado a tardar minuto y medio; en cuanto se va, se sigue)
    let hasta = Date().addingTimeInterval(150 * lento)
    while !lista() && Date() < hasta { usleep(300_000) }
    if !lista() { nota("\(nombre) no ha dicho cuándo se va su pantalla de carga") }
    pausa(1)
  }
  /// ¿Se ha ido ya la pantalla de carga, desde la última vez que se ha tocado el icono? (tests/mac/_toques.js)
  func lista() -> Bool {
    let log = (try? String(contentsOfFile: carpeta + "/toques.log", encoding: .utf8)) ?? ""
    return log.components(separatedBy: "TOCA el icono de").last?.contains("se va la pantalla de carga") ?? false
  }
  func enPantalla(_ x: XCUIElement) -> Bool {
    let f = x.frame
    return !f.isEmpty && inicio.frame.contains(CGPoint(x: f.midX, y: f.midY))
  }
  func vuelve(_ nombre: String = "WHIDER", conCarga: Bool = true) {
    app.terminate()
    pausa(1)
    abre(nombre, conCarga: conCarga)
  }

  // MARK: - Usarla

  /// El «+», el Calendario y una página del Cuaderno más larga que la pantalla, con el teclado del iPhone
  func test2Usar() throws {
    vuelve()
    _ = ve(app, "Nueva tarea", 30)
    let antes = recienAbierta()
    nota("sin teclado: " + antes.texto)
    seccionesEnSuSitio("de pie")
    toca("Nueva tarea")
    entra("Nueva tarea", "«+»")
    app.typeText("Llamar al dentista hoy a las 23:50")
    _ = escrito("23:50")
    pausa(1)
    guarda("12-nueva", app)
    ventanaEnSuSitio("Nueva tarea", "Añadir", "desde el icono")
    toca("Añadir")
    // Al crear una tarea con aviso, el iPhone pregunta por las notificaciones
    let pregunta = inicio.alerts.firstMatch
    let permitido = pregunta.waitForExistence(timeout: 8 * lento)
    if permitido {
      guarda("13-permiso", inicio)
      nota("pregunta por las notificaciones: " + pregunta.label)
      pregunta.buttons["Permitir"].tap()
    } else {
      nota("no pregunta por las notificaciones")
    }
    XCTAssertNotNil(escrito("Llamar al dentista"), "la tarea no sale en Inicio")
    enSuSitio(antes, "tras crear la tarea")
    if permitido {
      let hasta = Date().addingTimeInterval(8 * lento)
      while ve(app, "Activar notificaciones", 0) != nil && Date() < hasta { usleep(500_000) }
      XCTAssertNil(ve(app, "Activar notificaciones", 0), "con las notificaciones permitidas, Inicio las sigue ofreciendo")
      try avisa()
    }
    toca("Calendario")
    pausa(1)
    XCTAssertNotNil(escrito("Llamar al dentista"), "la tarea no sale en el Calendario")
    guarda("14-calendario", app)

    toca("Cuaderno")
    toca("Página en blanco", "BEGINSWITH")
    pausa(1)
    entra("Título de la página", "«Página en blanco»")
    escribePagina("Compra", "15-pagina")
    // En una línea vacía, el teclado va a poner una mayúscula y su Intro dice «con Mayús»: no por eso deja de ser Intro
    intro()
    intro()
    app.typeText("Fin")
    let fin = escrito("Fin")
    guarda("15-pagina-intro", app)
    let ahora = piezas()
    let d = ahora.last(where: { $0.nombre == "Dato 14" })
    if let d = d, let f = ahora.last(where: { $0.nombre == "Fin" }) {
      XCTAssertGreaterThan(f.marco.minY - d.marco.minY, d.marco.height * 1.5, "con Intro dos veces no queda una línea vacía")
    } else {
      XCTFail("Intro no pasa a la línea siguiente: " + (fin?.nombre ?? "no está lo escrito"))
    }
    toca("Ocultar el teclado")
    enSuSitio(antes, "tras escribir la página")
    guarda("15-pagina-sin-teclado", app)
    vuelve()
    toca("Cuaderno")
    toca("Compra", "BEGINSWITH")
    XCTAssertNotNil(escrito("Dato 14"), "al volver a abrirla, la página no tiene lo escrito")
  }

  /// Título y catorce líneas: más de lo que cabe con el teclado. Cada Intro es una línea nueva
  func escribePagina(_ titulo: String, _ foto: String) {
    app.typeText(titulo + "\n")
    for i in 1...14 { app.typeText("Dato \(i)" + (i < 14 ? "\n" : "")) }
    guard let linea = escrito("Dato 14") else { guarda("falta-pagina", app); return XCTFail("no está lo escrito en la página") }
    pausa(2)
    guarda(foto, app)
    XCTAssertEqual(linea.nombre, "Dato 14", "Intro no pasa a la línea siguiente")
    barraEnSuSitio(escrito("Dato 14", 1) ?? linea, titulo)
  }

  /// Un aviso de verdad con WHIDER abierta: una tarea que vence en este mismo minuto
  func avisa() throws {
    let campo = app.textFields["Nueva tarea para hoy"].firstMatch
    guard campo.waitForExistence(timeout: 10 * lento) else { return nota("el aviso no se prueba: no se ve el campo de Inicio") }
    campo.tap()
    let f = DateFormatter()
    f.locale = Locale(identifier: "en_GB")
    f.dateFormat = "HH:mm"
    app.typeText("Sacar la basura hoy a las " + f.string(from: Date()) + "\n")
    // Lo da en la propia app (arriba o abajo) y como notificación del iPhone, que sale fuera de ella
    var dentro = false
    var fuera = false
    let limite = NSPredicate(format: "label CONTAINS[c] %@", "hora límite")
    let hasta = Date().addingTimeInterval(45 * lento)
    repeat {
      if !dentro { dentro = escrito("sigue pendiente", 0) != nil }
      fuera = inicio.descendants(matching: .any).matching(limite).firstMatch.exists
      usleep(300_000)
    } while !fuera && Date() < hasta
    guarda("17-aviso", inicio)
    nota("aviso con la app abierta: dentro de ella, \(dentro ? "sí" : "no se ha visto") · notificación del iPhone, \(fuera ? "sí" : "no se ha visto")")
    XCTAssertTrue(dentro || fuera, "una tarea que vence no avisa, ni con la app abierta")
    vuelve()
  }

  /// Casillas y tablas en una página, sin soltar el teclado
  func test3Bloques() throws {
    vuelve()
    toca("Cuaderno")
    toca("Compra", "BEGINSWITH")
    guard let linea = escrito("Dato 3") else { return XCTFail("no está la página") }
    tocaLinea(linea)
    if !hayTeclado() { guarda("falta", app); return XCTFail("al tocar una línea no sale el teclado") }
    app.typeText("\n")
    toca("Casilla")
    if hayTeclado() { app.typeText("Pan\n") } else { XCTFail("al poner una casilla se cierra el teclado") }
    guard let casilla = escrito("Pan", 5) else { guarda("falta", app); return XCTFail("la casilla no tiene lo escrito") }
    // Intro en una casilla vacía: se sale de la lista
    intro()
    app.typeText("Suelto\n")
    let suelto = escrito("Suelto", 5)
    XCTAssertLessThan(suelto?.marco.minX ?? 999, casilla.marco.minX, "con Intro en una casilla vacía no se sale de la lista")
    if hayTeclado() { app.typeText("/") }
    pausa(2)
    guarda("18-menu", app)
    menuEnSuSitio("el menú de bloques")
    app.typeText("tabla")
    pausa(1)
    guarda("18-menu-tabla", app)
    toca("Tabla", "BEGINSWITH")
    if hayTeclado() { app.typeText("Leche") } else { XCTFail("al poner una tabla se cierra el teclado") }
    XCTAssertNotNil(escrito("Leche", 5), "la tabla no tiene lo escrito")
    guarda("19-tabla", app)
  }
  /// Un menú abierto mientras se escribe tiene que caber entero entre lo alto de la página y la barra del Cuaderno
  func menuEnSuSitio(_ cual: String) {
    let v = vista()
    nota(cual + ": " + v.texto)
    guard v.menu.count == 2, v.barra.count == 2 else { return XCTFail(cual + ": no se ve") }
    XCTAssertGreaterThanOrEqual(v.menu[0], 0, cual + " se sale por arriba")
    XCTAssertLessThanOrEqual(v.menu[1], v.barra[0] + 1, cual + " queda debajo de la barra o del teclado")
  }
  /// Un toque detrás de la última letra: ahí se queda el cursor
  func tocaLinea(_ x: Pieza) {
    let final = min(x.marco.maxX + 20, app.frame.width - 60)
    app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: final, dy: x.marco.midY)).tap()
  }

  /// Girado, la muesca queda a un lado: nada puede quedar debajo
  func test4Girado() throws {
    vuelve()
    _ = ve(app, "Regar las plantas", 30)
    XCUIDevice.shared.orientation = .landscapeLeft
    pausa(3)
    let ancho = app.frame.width
    let alto = app.frame.height
    nota("girado: \(ancho)×\(alto)")
    let clases = ["StaticText", "Button", "TextField", "TextView"]
    for s in ["Inicio", "Tareas", "Calendario", "Cuaderno", "Compra"] {
      toca(s, s == "Compra" ? "BEGINSWITH" : "==")
      pausa(2)
      guarda("16-girado-" + s, app)
      let hay = piezas().filter { x in
        clases.contains(x.tipo) && !x.nombre.isEmpty && x.marco.width > 0 && x.marco.maxY > 0 && x.marco.minY < alto
          && x.marco.maxX > 0 && x.marco.minX < ancho
      }
      let tapado = hay.filter { $0.marco.minX < 44 || $0.marco.maxX > ancho - 44 }.map { $0.nombre + " \($0.marco)" }
      nota("girado, " + s + ": \(hay.count) a la vista, " + (tapado.isEmpty ? "ninguno junto a los lados" : "junto a los lados " + tapado.joined(separator: " · ")))
      if s == "Inicio" { seccionesEnSuSitio("girado") }
      XCTAssertGreaterThan(hay.count, 3, s + ", girado: no se ve nada")
      // En las demás hay filas que se deslizan de lado, y es normal que lleguen al borde
      if s == "Inicio" || s == "Compra" { XCTAssertEqual(tapado, [], s + ": debajo de la muesca") }
    }
    // Y con el teclado, que girado ocupa más de la mitad: tiene que verse lo que se escribe
    toca("Nueva tarea")
    if hayTeclado() {
      pausa(1)
      guarda("20-girado-nueva", app)
      ventanaEnSuSitio("Nueva tarea", "Añadir", "girado", soloCampo: true)
    } else {
      XCTFail("girado, al pulsar «+» no sale el teclado")
    }
    // Al tocar fuera de ella se cierra
    app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: 70, dy: 60)).tap()
    pausa(3)
    guard let linea = piezas().first(where: { $0.nombre == "Dato 1" }) else { return XCTFail("girado, no se ve la página") }
    tocaLinea(linea)
    if !hayTeclado() { guarda("falta", app); return XCTFail("girado, al tocar una línea no sale el teclado") }
    app.typeText(" girado")
    guard let escrita = escrito("Dato 1 girado") else { guarda("falta", app); return XCTFail("girado, no sale lo que se escribe") }
    pausa(1)
    guarda("21-girado-teclado", app)
    barraEnSuSitio(escrita, "girado")
  }
  override func tearDown() { XCUIDevice.shared.orientation = .portrait }

  // MARK: - Guardar un archivo y volver

  /// De Inicio a una fila de un apartado de los ajustes
  func ajustes(_ apartado: String, _ fila: String) {
    toca("Tu cuenta y tus ajustes")
    pausa(1)
    for n in [apartado, fila] {
      for _ in 0..<4 where ve(app, n, 2, "BEGINSWITH") == nil { app.swipeUp() }
      // Lo que queda detrás de la barra de Safari, Xcode dice que se puede tocar
      if app === safari, let x = ve(app, n, 1, "BEGINSWITH"), x.frame.maxY > app.frame.height - 160 { app.swipeUp() }
      toca(n, "BEGINSWITH")
      pausa(1)
    }
  }
  /// Desde el icono, una descarga taparía la app sin nada con que volver (test6Archivos): «Guardar una copia» abre el menú de
  /// compartir del iPhone y, con él, se guarda en Archivos. Lo que ha quedado en el disco lo mira iphone.js
  func test4Guardar() throws {
    vuelve()
    ajustes("Datos y copias", "Guardar una copia")
    pausa(3)
    guarda("22-compartir", app)
    let nombre = "Guardar en Archivos"
    if ve(app, nombre, 8) == nil, let mas = ve(app, "Ver más", 2) { pulsa(mas); pausa(2) }
    for _ in 0..<3 where ve(app, nombre, 2) == nil { app.swipeUp() }
    if let x = ve(app, nombre) {
      pulsa(x)
      pausa(5)
      guarda("23-archivos", app)
      // La ventana de Archivos es de iOS y, con el Mac muy cargado, tarda en decir qué botones tiene aunque ya se vean
      if let si = ve(app, "Guardar", 40) ?? ve(app, "Mover", 1) ?? ve(app, "OK", 1) { pulsa(si) } else { XCTFail("en Archivos no se ve «Guardar»") }
      pausa(5)
    } else {
      guarda("falta-inicio", inicio)
      XCTFail("«Guardar una copia» no abre el menú de compartir, o no tiene «\(nombre)»")
    }
    guarda("24-guardada", app)
    XCTAssertNotNil(ve(app, "Guardar una copia", 15, "BEGINSWITH"), "después de guardar la copia no se vuelve a la app")
  }
  /// Copiar el texto de una tarea y una línea del Cuaderno: lo que llega al portapapeles del iPhone lo mira iphone.js
  func test4CopiarTarea() throws {
    vuelve()
    guard let tarea = escrito("Regar las plantas", 20) else { guarda("falta", app); return XCTFail("no está la tarea") }
    tocaLinea(tarea)
    toca("Más opciones de la tarea")
    toca("Copiar el texto", "BEGINSWITH")
    guarda("27-copiar-tarea", app)
  }
  func test4CopiarBloque() throws {
    vuelve()
    toca("Cuaderno")
    toca("Compra", "BEGINSWITH")
    guard let linea = escrito("Dato 3") else { guarda("falta", app); return XCTFail("no está la página") }
    tocaLinea(linea)
    toca("Opciones del bloque", "BEGINSWITH")
    toca("Copiar", "BEGINSWITH")
    guarda("28-copiar-bloque", app)
  }
  /// «Pegar debajo» pone lo copiado en otra app (iphone.js: un enlace a otra web), y ese enlace se abre al tocarlo
  func test4Enlace() throws {
    vuelve()
    toca("Cuaderno")
    toca("Compra", "BEGINSWITH")
    guard let linea = escrito("Dato 3") else { guarda("falta", app); return XCTFail("no está la página") }
    tocaLinea(linea)
    toca("Opciones del bloque", "BEGINSWITH")
    toca("Pegar debajo", "BEGINSWITH")
    // iOS pregunta con un globo antes de dejar leer lo que viene de otra app
    if let si = ve(app, "Pegar", 4) ?? ve(inicio, "Pegar", 2) { pulsa(si) } else { nota("iOS no pregunta antes de pegar") }
    guard let enlace = ve(app, "las entradas", 10) else { guarda("falta", app); return XCTFail("«Pegar debajo» no pone lo copiado en otra app") }
    guarda("29-pegado", app)
    pulsa(enlace)
    // Su página (la política de privacidad) sale en una ventana encima de la app
    let abierta = ve(app, "En resumen", 20) != nil
    guarda("29-enlace", app)
    guard abierta else { return XCTFail("un enlace del Cuaderno no se abre al tocarlo") }
    if let x = ve(app, "Cerrar", 3) ?? ve(app, "OK", 2) { pulsa(x) } else { XCTFail("la página del enlace no se puede cerrar") }
    pausa(3)
    guarda("29-de-vuelta", app)
    XCTAssertNil(ve(app, "En resumen", 1), "la página del enlace sigue encima de la app")
    guard let otra = ve(app, "las entradas", 10) else { return XCTFail("de la página del enlace no se vuelve a la app") }
    // Para cambiar su texto, se mantiene pulsado: qué sale
    otra.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).press(forDuration: 1.2)
    pausa(2)
    guarda("29-mantenido", app)
    nota("manteniendo pulsado un enlace del Cuaderno: " + vista().texto + " · se ofrece " + piezas().filter { $0.tipo == "MenuItem" || $0.tipo == "Button" }.map { $0.nombre }.joined(separator: ", "))
  }
  /// La política de privacidad se abre encima de la app; en iOS 18, a pantalla completa y sin nada del iPhone para cerrarla
  func test4Paginas() throws {
    vuelve()
    let fila = "Política de privacidad completa"
    ajustes("Privacidad", fila)
    pausa(5)
    guarda("25-privacidad", app)
    nota("la política de privacidad, desde el icono: " + piezas().filter { $0.tipo == "Button" && !$0.nombre.isEmpty }.map { $0.nombre }.joined(separator: ", "))
    toca("Volver a WHIDER")
    pausa(3)
    guarda("26-de-vuelta", app)
    XCTAssertNotNil(ve(app, fila, 15, "BEGINSWITH"), "desde la política de privacidad no se vuelve a la app")
  }
  /// Una página de control, abierta desde su icono (tests/mac/_toques.js): qué hace iOS con una descarga corriente y con otra
  /// página de la misma web, y con qué se vuelve
  func test6Archivos() throws {
    guard instala(direccion("ARCHIVOS"), seVe: "Bajar", icono: "Ficheros") else { return }
    for (i, b) in ["Bajar", "En papel", "Bajar un PDF", "Otra página", "Mandar"].enumerated() {
      vuelve("Ficheros", conCarga: false)
      // Recién abierta otra vez, el simulador no siempre la ve
      if ve(app, b, 20) == nil { vuelve("Ficheros", conCarga: false) }
      guard ve(app, b, 40) != nil else { guarda("falta", app); XCTFail("no se abre la página de control"); continue }
      toca(b)
      pausa(6)
      let pregunta = app.alerts.firstMatch
      if pregunta.exists {
        guarda("61-pregunta-\(i)", app)
        nota("«\(b)», desde el icono, pregunta antes: " + pregunta.label + " (" + pregunta.buttons.allElementsBoundByIndex.map { $0.label }.joined(separator: ", ") + ")")
        let si = pregunta.buttons["Descargar"].firstMatch
        if si.exists { pulsa(si) }
        pausa(6)
      }
      guarda("60-ficheros-\(i)", app)
      nota("«\(b)», desde el icono: " + comoSeVuelve(b))
    }
  }
  func comoSeVuelve(_ boton: String) -> String {
    let hay = piezas().filter { $0.tipo == "Button" && !$0.nombre.isEmpty }.map { $0.nombre }.joined(separator: ", ")
    if ve(app, boton, 2) != nil { return "la página sigue a la vista (\(hay))" }
    for n in ["Cerrar", "OK", "Listo", "Cancelar"] {
      guard let x = ve(app, n, 1) else { continue }
      pulsa(x)
      pausa(3)
      if ve(app, boton, 3) != nil { return "se vuelve con «\(n)» (\(hay))" }
    }
    let borde = app.coordinate(withNormalizedOffset: CGVector(dx: 0.0, dy: 0.5))
    borde.press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.5)))
    pausa(3)
    return (ve(app, boton, 3) != nil ? "solo se vuelve deslizando desde el borde" : "NO SE PUEDE VOLVER") + " (\(hay))"
  }
  /// La misma página de control, en Safari: descargas que se aceptan unos segundos después de pedirlas
  func test6Descargas() throws {
    app = safari
    safari.launch()
    safari.open(URL(string: direccion("ARCHIVOS"))!)
    sinConsejo(20)
    for (i, b) in ["Bajar", "Bajar y soltar"].enumerated() {
      guard ve(safari, b, 40) != nil else { guarda("falta", safari); return XCTFail("no se abre la página de control") }
      toca(b)
      pausa(5)
      guarda("62-descarga-\(i)", safari)
      if let si = ve(safari, "Descargar", 5) { pulsa(si) } else { nota("«\(b)»: Safari no pregunta antes") }
      pausa(6)
      guarda("63-descarga-\(i)", safari)
    }
    toca("Otra app")
    pausa(4)
    guarda("64-otra-app", safari)
  }
  /// El enlace de una invitación. En el iPhone no hay app que abrir: su botón lleva a WHIDER en la web
  func test9Invitacion() throws {
    app = safari
    safari.launch()
    safari.open(URL(string: direccion("PORTADA") + "i/?c=WH-ABC123&k=clave&t=f&n=Ana")!)
    sinConsejo(5)
    guard ve(safari, "Ana te invita a conectar", 60) != nil else { guarda("falta", safari); return XCTFail("no se abre la invitación") }
    guarda("47-invitacion", safari)
    toca("Abrir WHIDER")
    let bien = dentro(safari, 40)
    guarda("48-invitacion-abierta", safari)
    XCTAssertTrue(bien, "la invitación no abre WHIDER")
  }
  /// En Safari sí se descarga. Pregunta antes, y se tarda un poco en contestar
  func test9Guardar() throws {
    app = safari
    safari.launch()
    safari.open(URL(string: direccion("WEB"))!)
    sinConsejo(5)
    if ve(safari, "Tu cuenta y tus ajustes", 30) == nil { omite() }
    ajustes("Datos y copias", "Guardar una copia")
    pausa(4)
    guarda("45-safari-pregunta", safari)
    if let si = ve(safari, "Descargar", 5) ?? ve(inicio, "Descargar", 1) { pulsa(si) } else { nota("Safari no pregunta antes de descargar") }
    pausa(6)
    guarda("46-safari-descargada", safari)
    XCTAssertNotNil(ve(app, "Guardar una copia", 10, "BEGINSWITH"), "en Safari, después de descargar la copia no se ve la app")
  }

  // MARK: - En Safari, sin instalar

  /// La barra de abajo de Safari no tapa la de WHIDER, y la del Cuaderno queda encima del teclado
  func test9Safari() throws {
    app = safari
    safari.launch()
    safari.open(URL(string: direccion("PORTADA"))!)
    sinConsejo(20)
    guard let abrir = ve(safari, "Abrir", 60, "BEGINSWITH") else { guarda("falta", safari); return XCTFail("en la portada no se ve «Abrir»") }
    guarda("39-portada", safari)
    pulsa(abrir)
    guard ve(safari, "Omitir", 60) != nil else { guarda("falta", safari); return XCTFail("«Abrir» no lleva a la presentación") }
    omite()
    pausa(2)
    guarda("40-safari", safari)
    let antes = recienAbierta()
    nota("Safari, sin teclado: " + antes.texto)
    let hay = piezas()
    // La de Safari empieza en el botón de junto a la dirección o, desde iOS 26, en «Más»
    let suya = hay.filter { ($0.nombre == "Más" || $0.nombre == "Menú de página") && $0.tipo == "Button" }.map { $0.marco.minY }.min()
    if let suya = suya, let nuestra = hay.last(where: { $0.nombre == "Cuaderno" && $0.tipo == "Button" }) {
      XCTAssertLessThanOrEqual(nuestra.marco.maxY, suya + 1, "la barra de Safari tapa la de WHIDER")
    } else {
      XCTFail("no se ven la barra de Safari y la de WHIDER")
    }
    toca("Nueva tarea")
    entra("Nueva tarea", "«+»")
    app.typeText("Comprar pan hoy")
    _ = escrito("Comprar pan hoy")
    pausa(1)
    guarda("41-safari-nueva", safari)
    ventanaEnSuSitio("Nueva tarea", "Añadir", "en Safari")
    toca("Añadir")
    XCTAssertNotNil(escrito("Comprar pan"), "en Safari, la tarea no sale en Inicio")
    toca("Cuaderno")
    toca("Página en blanco", "BEGINSWITH")
    pausa(1)
    entra("Título de la página", "«Página en blanco»")
    escribePagina("Viaje", "42-safari-pagina")
    toca("Ocultar el teclado")
    enSuSitio(antes, "Safari, tras escribir la página")
    guarda("43-safari-sin-teclado", safari)
    // Fuera de las ventanas, un campo al final de la pantalla que recibe el cursor al tocar otra cosa, como al responder en un
    // chat (tests/mac/_toques.js lo pone): también tiene que verse
    safari.open(URL(string: direccion("WEB") + "?como=chat")!)
    guard ve(safari, "Responder", 60) != nil else { guarda("falta", safari); return XCTFail("no sale el campo de abajo") }
    pausa(2)
    toca("Responder")
    if !hayTeclado() { XCTFail("al responder no sale el teclado") }
    pausa(2)
    guarda("44-safari-campo-de-abajo", safari)
    let v = vista()
    guard let campo = piezas().last(where: { $0.nombre == "Mensaje" && $0.marco.height > 0 }) else { return XCTFail("no se ve el campo de abajo") }
    nota("Safari, un campo de abajo del todo: \(campo.marco) · " + v.texto)
    XCTAssertLessThanOrEqual(campo.marco.maxY, arriba + CGFloat(v.alto) + 1, "el teclado tapa el campo en el que se responde")
    XCTAssertGreaterThanOrEqual(campo.marco.minY, arriba - 1, "el campo en el que se responde se sale por arriba")
  }

  /// Mantener pulsado un mensaje de un chat, que pone la prueba (tests/e2e/_chat.js). Safari no avisa a la página de que se
  /// mantiene pulsado y, al levantar el dedo, puede mandarle un clic: el menú del mensaje tiene que salir y quedarse
  func test9Mensaje() throws {
    app = safari
    safari.launch()
    safari.open(URL(string: direccion("WEB") + "?como=mensajes")!)
    sinConsejo(5)
    guard let x = ve(safari, "¿Compras tú el pan?", 60) else { guarda("falta", safari); return XCTFail("no sale el chat") }
    pausa(2)
    apunta("MANTIENE PULSADO el mensaje")
    x.press(forDuration: 1.2)
    apunta("lo suelta")
    pausa(2)
    guarda("45-mensaje", safari)
    guard let r = ve(safari, "Responder") else { return XCTFail("al soltar el mensaje, su menú ya no está") }
    pulsa(r)
    XCTAssertTrue(ve(safari, "Respondiendo a", 8, "BEGINSWITH") != nil, "«Responder» no hace nada")
    // Con el teclado fuera siguen a la vista el nombre del chat, lo último que se ha dicho y el campo
    if !hayTeclado() { XCTFail("al responder a un mensaje no sale el teclado") }
    pausa(2)
    guarda("46-responder", safari)
    let v = vista(), hay = piezas(safari)
    for t in ["Contacto", "Voy ahora", "Escribe un mensaje"] {
      guard let x = hay.last(where: { ($0.nombre == t || $0.resto.contains("'" + t)) && $0.marco.height > 0 }) else { XCTFail("al responder en un chat no está «\(t)»"); continue }
      nota("al responder en un chat, «\(t)»: \(x.marco) · " + v.texto)
      XCTAssertGreaterThanOrEqual(x.marco.minY, arriba - 1, "al responder en un chat, «\(t)» se sale por arriba")
      XCTAssertLessThanOrEqual(x.marco.maxY, arriba + CGFloat(v.alto) + 1, "al responder en un chat, el teclado tapa «\(t)»")
    }
    // Un dedo nunca está quieto del todo: aunque se mueva un poco al mantener pulsado, el menú sale igual
    safari.open(URL(string: direccion("WEB") + "?como=mensajes")!)
    sinConsejo(3)
    guard let otro = ve(safari, "¿Compras tú el pan?", 60) else { guarda("falta", safari); return XCTFail("no sale el chat la segunda vez") }
    pausa(2)
    apunta("MANTIENE PULSADO el mensaje moviendo un poco el dedo")
    let c = otro.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
    c.press(forDuration: 0.1, thenDragTo: c.withOffset(CGVector(dx: 3, dy: 2)), withVelocity: .slow, thenHoldForDuration: 1.2)
    apunta("lo suelta")
    pausa(2)
    guarda("47-mensaje-moviendo", safari)
    XCTAssertTrue(ve(safari, "Responder") != nil, "si el dedo se mueve un poco, el menú del mensaje no sale")
  }

  /// Con letra de menos de 16 puntos en un campo, Safari amplía la página al tocarlo y la deja así. La página, con los campos de
  /// WHIDER de letra más pequeña, la pone la prueba (tests/mac/_toques.js)
  func test9Campos() throws {
    app = safari
    safari.launch()
    for campo in ["Celda", "Código", "Buscar en la base de datos"] {
      safari.open(URL(string: direccion("WEB") + "?como=campos")!)
      sinConsejo(3)
      guard let x = escrito(campo, 60) else { guarda("falta", safari); return XCTFail("no se ve «\(campo)»") }
      pausa(2)
      pulsa(x, safari)
      if !hayTeclado() { XCTFail("al tocar «\(campo)» no sale el teclado") }
      pausa(2)
      nota("al tocar «\(campo)»: " + vista().texto)
      XCTAssertFalse(vista().texto.contains("ampliada"), "al tocar «\(campo)», Safari amplía la página")
      guarda("47-" + String(campo.prefix(6)), safari)
    }
  }

  /// Cada vez que se pone el dedo, a la app le llega un cambio de otro dispositivo y sale un aviso. Si la pantalla se repintara
  /// entonces, Safari se quedaría el toque: cuáles llegan lo apunta la página, y lo mira tests/mac/iphone.js
  func test9Cambios() throws {
    app = safari
    safari.launch()
    safari.open(URL(string: direccion("WEB") + "?como=cambios")!)
    sinConsejo(3)
    guard ve(safari, "Completar: Regar", 60) != nil else { guarda("falta", safari); return XCTFail("no se ven las tareas") }
    for t in ["Completar: Regar", "Completar: Leer", "Completar: Correr", "Completar: Llamar", "Tareas", "Calendario", "Cuaderno", "Inicio"] {
      guard let x = ve(safari, t, 8) else { guarda("falta", safari); return XCTFail("no se ve «\(t)»") }
      apunta("TOCA «\(t)»")
      x.press(forDuration: 0.12)
      pausa(2)
    }
    guarda("47-cambios", safari)
    XCTAssertTrue(ve(safari, "Completar: Llamar", 1) == nil, "después de tocar las tareas siguen sin hacer")
  }

  // MARK: - Entrar con la cuenta

  /// La web de esta prueba usa las cuentas de los emuladores de Firebase; ya hay una, y su ventana la ofrece
  let botonGoogle = "Continuar con Google"
  let cuenta = "persona@example.com"

  /// ¿Dónde ha quedado la ventana para entrar: encima de la app o en Safari?
  func ventana() -> XCUIApplication { safari.state == .runningForeground && app.state != .runningForeground ? safari : app }
  /// Desde el icono se entra en dos pasos: el botón de la app abre encima la página para entrar de WHIDER y el de esa página,
  /// que se llama igual, la ventana de Google. Lo que hay debajo también sale en la lista: el de la página va tras su texto
  func abreGoogle(_ foto: String) -> Bool {
    toca(botonGoogle)
    let texto = "Pulsa el botón para continuar"
    // Al abrir la primera ventana de Safari encima de una app, un simulador cargado de trabajo se ha llegado a parar un minuto
    guard ve(app, texto, 90, "BEGINSWITH") != nil else {
      guarda("falta-pagina", ventana())
      XCTFail("desde el icono no se abre la página para entrar")
      return false
    }
    pausa(2)
    guarda(foto, app)
    let hay = piezas()
    let botones = hay.filter { $0.tipo == "Button" && $0.nombre == botonGoogle }
    nota("«\(botonGoogle)»: " + botones.map { "\($0.marco)" }.joined(separator: " · "))
    guard let abajo = hay.last(where: { $0.nombre.hasPrefix(texto) })?.marco.maxY,
      let boton = botones.min(by: { abs($0.marco.minY - abajo) < abs($1.marco.minY - abajo) })
    else {
      XCTFail("en la página para entrar no está el botón de Google")
      return false
    }
    apunta("TOCA el botón de la página en \(Int(boton.marco.midX)),\(Int(boton.marco.midY))")
    app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: boton.marco.midX, dy: boton.marco.midY)).tap()
    return true
  }

  /// Una página de control, abierta desde su icono: qué ventanas encuentran a la app que las abre (tests/mac/_ventanas.js).
  /// De eso depende que se vuelva de entrar con Google. Lo que pasa lo cuenta el registro
  func test6Ventanas() throws {
    guard instala(direccion("VENTANAS"), seVe: "Con window.open", icono: "Ventanas") else { return }
    abre("Ventanas", conCarga: false)
    guard ve(app, "Con window.open", 60) != nil else { guarda("falta", app); return XCTFail("no se abre la página de control") }
    // Una página aparte de la propia web, que entra ella con Google
    toca("En una página aparte")
    if let entra = ve(app, "Entrar aquí", 20) {
      pulsa(entra)
      if let fila = laCuenta(app, 30) { pulsa(fila, app) } else { nota("aparte: no sale la ventana de Google") }
      pausa(10)
    } else {
      nota("aparte: no se abre la página")
    }
    guarda("54-aparte", app)
    for (i, b) in ["De la propia web", "Con window.open", "Primero la ventana", "En la misma ventana"].enumerated() {
      cierraVentanas()
      toca(b)
      pausa(5)
      guarda("50-ventana-\(i)", app)
      if i < 3 {
        // Otra más desde esa, y a otra web y de vuelta, como al entrar con Google: si la app se entera, la cierra ella
        if let otra = ve(app, "Otra ventana", 3) {
          pulsa(otra)
          pausa(5)
          if let x = ve(app, "Terminar", 3) { pulsa(x); pausa(3) }
        }
        if let ida = ve(app, "Ir y volver", 3) { pulsa(ida); pausa(8) }
        guarda("53-vuelta-\(i)", app)
      } else if let x = ve(app, "Volver a la app", 3) {
        pulsa(x)
        pausa(4)
      }
    }
    // Y a Safari, que es donde sí se puede entrar
    cierraVentanas()
    toca("Abrir en Safari")
    pausa(6)
    guarda("56-abrir-en-safari", inicio)
    let pregunta = inicio.alerts.firstMatch
    if pregunta.exists {
      nota("al abrir en Safari pregunta: " + pregunta.label + " · " + pregunta.buttons.allElementsBoundByIndex.map { $0.label }.joined(separator: ", "))
      pregunta.buttons.allElementsBoundByIndex.last?.tap()
      pausa(6)
    }
    nota("«Abrir en Safari»: la app \(app.state.rawValue), Safari \(safari.state.rawValue) (4 es delante)")
  }
  /// Fuera las ventanas que hayan quedado encima; si la app no vuelve a verse, se abre otra vez
  func cierraVentanas() {
    for _ in 0..<4 {
      if ve(app, "Con window.open", 1) != nil { return }
      guard let x = ve(app, "Cerrar", 2) else { break }
      pulsa(x)
      pausa(2)
    }
    if ve(app, "Con window.open", 4) == nil {
      vuelve("Ventanas", conCarga: false)
      _ = ve(app, "Con window.open", 30)
    }
  }

  /// La cuenta, en la página del emulador. Esa página se recoloca mientras carga, y si algo se va justo cuando Xcode lo mira, da
  /// la prueba por fallida: se lee la pantalla entera de una vez, hasta que está quieta
  func laCuenta(_ a: XCUIApplication, _ segundos: Double = 40) -> Pieza? {
    let hasta = Date().addingTimeInterval(segundos * lento)
    var antes = CGRect.zero
    repeat {
      if let x = piezas(a).last(where: { $0.resto.contains(cuenta) && !$0.marco.isEmpty }) {
        if x.marco == antes { return x }
        antes = x.marco
      }
      usleep(500_000)
    } while Date() < hasta
    return nil
  }
  func pulsa(_ x: Pieza, _ a: XCUIApplication) {
    apunta("TOCA «\(x.nombre)» en \(Int(x.marco.midX)),\(Int(x.marco.midY))")
    a.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: x.marco.midX, dy: x.marco.midY)).tap()
    apunta("tocado")
  }

  /// ¿Dentro ya de WHIDER? La primera vez con la cuenta, en la presentación; si otra prueba ya la ha pasado, en Inicio
  func dentro(_ a: XCUIApplication, _ segundos: Double) -> Bool {
    let hasta = Date().addingTimeInterval(segundos * lento)
    repeat {
      if piezas(a).contains(where: { $0.nombre == "Omitir" || $0.resto.contains("Nueva tarea para hoy") }) { return true }
      usleep(500_000)
    } while Date() < hasta
    return false
  }

  /// Ese primer toque en «Continuar con Google», con Safari recién abierto, muchas veces: con el Mac libre y con el Mac lento. Los
  /// clics no hacen nada, para poder tocar lo mismo otra vez
  func test0Google() throws {
    let hasta = Date().addingTimeInterval(15 * 60)
    var vuelta = 0
    while Date() < hasta && vuelta < 60 {
      let parte = [0, 0.6, 0.75][vuelta % 3]
      vuelta += 1
      safari.terminate()
      safari.launch()
      safari.open(URL(string: direccion("CUENTAS") + "?como=quieta")!)
      sinConsejo(vuelta == 1 ? 20 : 2)
      guard let boton = ve(safari, botonGoogle, 60) else { nota("no se ve «\(botonGoogle)»"); continue }
      guarda("0-google", safari)
      let ocupados = ocupa(parte)
      for toque in ["el primero", "el segundo"] {
        apunta("caso la pantalla de entrar, \(parte == 0 ? "Mac libre" : "Mac al \(Int(100 - parte * 100)) %"), \(toque)")
        boton.tap()
        apunta("tocado")
        usleep(parte == 0 ? 1_200_000 : 2_500_000)
      }
      ocupados.forEach { $0.cancel() }
      if parte > 0 { usleep(2_500_000) }
    }
    pausa(2)
    nota("Safari abierto de nuevo \(vuelta) veces")
  }

  /// Entrar con Google desde Safari muchas veces seguidas, con el Mac libre y con el Mac lento. Cada vez se abre Safari de nuevo
  /// (detrás queda la pestaña de antes, también con WHIDER), y la página cierra la sesión sola nada más entrar
  func test0Vuelta() throws { vueltas("?como=vuelta") }
  func test0VueltaSin() throws { vueltas("?como=vuelta&sin=trabajador") }
  func vueltas(_ con: String) {
    let hasta = Date().addingTimeInterval(20 * 60)
    var vuelta = 0
    while Date() < hasta {
      let parte = [0, 0.6][vuelta % 2]
      vuelta += 1
      safari.terminate()
      safari.launch()
      safari.open(URL(string: direccion("CUENTAS") + con)!)
      sinConsejo(vuelta == 1 ? 20 : 2)
      guard let boton = ve(safari, botonGoogle, 60) else {
        nota("\(vuelta): no se ve «\(botonGoogle)» · \(viva()) · se ve: \(seVe(safari))")
        continue
      }
      let ocupados = ocupa(parte)
      apunta("caso \(vuelta), \(parte == 0 ? "Mac libre" : "Mac al \(Int(100 - parte * 100)) %")")
      pulsa(boton)
      elige(laCuenta(safari, 40), safari, vuelta)
      ocupados.forEach { $0.cancel() }
      esperaFuera()
    }
    apunta("caso -")
    nota("Se ha intentado entrar \(vuelta) veces")
  }
  /// La página cierra la sesión sola un poco después de entrar: se espera a que vuelva a pedir la cuenta
  func esperaFuera() {
    let limite = Date().addingTimeInterval(15)
    while Date() < limite && !haSalido() { usleep(300_000) }
    usleep(2_500_000)
  }
  func haSalido() -> Bool {
    let t = (try? String(contentsOfFile: carpeta + "/toques.log", encoding: .utf8)) ?? ""
    guard let acceso = t.split(separator: "\n").last(where: { $0.contains(" acceso: ") }) else { return false }
    return !acceso.contains(", dentro")
  }
  /// Se elige la cuenta y se espera a que la página diga que está dentro. Si la lista sigue abierta, se toca otra vez
  func elige(_ fila: Pieza?, _ a: XCUIApplication, _ vuelta: Int) {
    guard let fila = fila else { return nota("\(vuelta): no sale la cuenta · \(viva()) · se ve: \(seVe(a))") }
    pulsa(fila, a)
    apunta("cuenta elegida")
    let limite = Date().addingTimeInterval(110)
    var otraVez = Date().addingTimeInterval(20)
    while Date() < limite && !entrado() {
      usleep(500_000)
      guard Date() > otraVez else { continue }
      otraVez = Date().addingTimeInterval(25)
      if let otra = laCuenta(a, 2) {
        apunta("la lista sigue abierta: se toca otra vez")
        pulsa(otra, a)
      }
    }
    guard !entrado() else { return }
    nota("\(vuelta): no se entra · \(viva()) · se ve: \(seVe(a))")
    guarda("falta-entrar-\(vuelta)", a)
  }

  /// Lo mismo desde el icono: WHIDER abre su página para entrar y esa, la ventana de Google
  func test0VueltaIcono() throws { vueltasIcono() }
  func test0VueltaIconoSin() throws { vueltasIcono() }
  func vueltasIcono() {
    guard instala(direccion("CUENTAS"), seVe: botonGoogle, icono: "Cuentas") else { return }
    let hasta = Date().addingTimeInterval(18 * 60)
    var vuelta = 0
    while Date() < hasta {
      let parte = [0, 0.6][vuelta % 2]
      vuelta += 1
      vuelve("Cuentas")
      guard ve(app, botonGoogle, 60) != nil else {
        nota("\(vuelta): no se ve «\(botonGoogle)» · \(viva()) · se ve: \(seVe(app))")
        continue
      }
      let ocupados = ocupa(parte)
      apunta("caso \(vuelta), \(parte == 0 ? "Mac libre" : "Mac al \(Int(100 - parte * 100)) %")")
      if abreGoogle("0-icono") { elige(laCuenta(app, 40), app, vuelta) }
      ocupados.forEach { $0.cancel() }
      esperaFuera()
    }
    apunta("caso -")
    nota("Se ha intentado entrar \(vuelta) veces")
  }

  /// Con otra pestaña de WHIDER detrás, se sale de Safari un rato (al inicio del iPhone) y se vuelve, muchas veces. Lo que tarda la red
  /// ya de vuelta lo cuenta la página
  func test0Fuera() throws { salidas("?como=vuelta") }
  func test0FueraSin() throws { salidas("?como=vuelta&sin=trabajador") }
  func salidas(_ con: String) {
    let hasta = Date().addingTimeInterval(20 * 60)
    var vuelta = 0
    while Date() < hasta {
      let parte = [0, 0.6][vuelta % 2], fuera = [6, 6, 30, 30, 75, 75][vuelta % 6]
      if vuelta % 6 == 0 {
        safari.terminate()
        safari.launch()
        safari.open(URL(string: direccion("CUENTAS") + con)!)
        sinConsejo(vuelta == 0 ? 20 : 2)
        if ve(safari, botonGoogle, 60) == nil { nota("no se ve «\(botonGoogle)» · \(viva())") }
        usleep(4_000_000)
      }
      vuelta += 1
      let ocupados = ocupa(parte)
      apunta("caso \(vuelta), \(parte == 0 ? "Mac libre" : "Mac al \(Int(100 - parte * 100)) %"), \(fuera) s fuera")
      XCUIDevice.shared.press(.home)
      usleep(UInt32(fuera) * 1_000_000)
      safari.activate()
      usleep(14_000_000)
      ocupados.forEach { $0.cancel() }
      usleep(1_000_000)
    }
    apunta("caso -")
    nota("Se ha salido y vuelto \(vuelta) veces")
  }
  /// ¿Ha dicho la página que ya está dentro, desde el último «caso»?
  func entrado() -> Bool {
    let t = (try? String(contentsOfFile: carpeta + "/toques.log", encoding: .utf8)) ?? ""
    let lineas = t.split(separator: "\n")
    guard let caso = lineas.lastIndex(where: { $0.contains(" caso ") }) else { return false }
    // (lo que no pudo salir de la página de antes llega ahora, con su hora)
    let desde = lineas[caso].prefix(9)
    return lineas[caso...].contains { $0.contains(", dentro") && $0.prefix(9) > desde }
  }

  /// En Safari: la ventana de Google es otra pestaña, y al terminar se vuelve a WHIDER con la sesión puesta
  func test7EntrarSafari() throws {
    safari.launch()
    safari.open(URL(string: direccion("CUENTAS"))!)
    sinConsejo(20)
    guard let boton = ve(safari, botonGoogle, 60) else { guarda("falta-safari", safari); return XCTFail("no se ve «\(botonGoogle)»") }
    guarda("30-safari", safari)
    pulsa(boton)
    var fila = laCuenta(safari, 25)
    if fila == nil, let otra = ve(safari, botonGoogle, 3) {
      // Con el Mac muy cargado, el iPhone cancela a veces un toque: a la página le llega el dedo y se lo quitan, sin «click»
      nota("en Safari no se ha abierto la ventana para entrar: se toca otra vez · " + ultimos(4))
      guarda("30-safari-otra-vez", safari)
      pulsa(otra)
      fila = laCuenta(safari)
    }
    guard let cual = fila else { guarda("falta-safari", safari); return XCTFail("en Safari no se abre la ventana para entrar") }
    guarda("31-safari-ventana", safari)
    let bien = entraCon(cual, safari)
    guarda("32-safari-dentro", safari)
    if !bien {
      // Qué ha pasado: si la página sigue viva, si solo iba lenta y si la sesión está puesta al volver a cargarla
      nota("en Safari no se ha vuelto a WHIDER: " + viva() + " · se ve: " + seVe(safari) + " · " + ultimos(5))
      nota("en Safari, medio minuto después: " + (dentro(safari, 30) ? "dentro" : "igual · " + viva() + " · se ve: " + seVe(safari)))
      if let x = safari.buttons.matching(identifier: "ReloadButton").allElementsBoundByIndex.first(where: { $0.exists }) { pulsa(x) }
      nota("en Safari, al volver a cargar la página: " + (dentro(safari, 40) ? "dentro" : viva() + " · se ve: " + seVe(safari)))
      guarda("32-safari-recargada", safari)
    }
    XCTAssertTrue(bien, "en Safari no se vuelve a WHIDER con la sesión puesta")
  }
  func seVe(_ a: XCUIApplication) -> String {
    let nombres = piezas(a).map { $0.nombre }.filter { !$0.isEmpty }
    return String(nombres.count) + " cosas: " + nombres.prefix(14).joined(separator: " | ").prefix(400)
  }

  /// Elige la cuenta en la página del emulador y espera a estar dentro. Esa página no atiende hasta que ha cargado entera: si la
  /// lista sigue ahí, se toca otra vez
  func entraCon(_ fila: Pieza, _ a: XCUIApplication) -> Bool {
    pulsa(fila, a)
    if dentro(a, 20) { return true }
    for _ in 1...2 {
      guard let otra = laCuenta(a, 3) else { return dentro(a, 30) }
      nota("tras tocar la cuenta, la lista sigue abierta: se toca otra vez")
      guarda("36-lista", a)
      pulsa(otra, a)
      if dentro(a, 25) { return true }
    }
    return dentro(a, 10)
  }

  /// Desde el icono: cerrar la ventana sin entrar deja volver a intentarlo, y al entrar se vuelve con la sesión puesta
  func test7EntrarIcono() throws {
    guard instala(direccion("CUENTAS"), seVe: botonGoogle, icono: "Cuentas") else { return }
    abre("Cuentas")
    guard ve(app, botonGoogle, 60) != nil else { guarda("falta", app); return XCTFail("desde el icono no se ve «\(botonGoogle)»") }
    guarda("33-icono", app)
    guard abreGoogle("33-icono-pagina") else { return }
    XCTAssertNotNil(laCuenta(app), "desde el icono no se abre la ventana para entrar")
    guarda("34-icono-ventana", app)

    // Se cierran sin haber entrado, la de Google con el botón del iPhone («OK» hasta iOS 18) y la de WHIDER con el suyo, que en
    // iOS 18 es el único que hay: el botón de la app vuelve a servir
    if let x = ve(app, "Cerrar", 3) ?? ve(app, "OK", 2) { pulsa(x) } else { XCTFail("la ventana de Google no se puede cerrar") }
    pausa(3)
    guarda("35-icono-sin-google", app)
    toca("Cancelar")
    pausa(3)
    guarda("35-icono-cerrada", app)
    guard abreGoogle("35-icono-otra-vez") else { return XCTFail("tras cerrar la ventana sin entrar, el botón ya no responde") }
    guard let fila = laCuenta(app) else { guarda("falta", app); return XCTFail("no se ve la cuenta en la ventana") }
    let bien = entraCon(fila, app)
    guarda("36-icono-dentro", app)
    guard bien else { return XCTFail("desde el icono no se vuelve a WHIDER con la sesión puesta") }
    seQueda("Cuentas")
  }
  /// Dentro ya con la cuenta: se escribe una tarea y, al volver a abrirla, siguen la sesión y la tarea
  func seQueda(_ icono: String) {
    // Es una cuenta de antes que no ha hecho la presentación: sale cuando la nube lo dice, y aquí puede tardar. Se sigue cuando
    // Inicio lleva un rato a la vista sin ella
    let campo = app.textFields["Nueva tarea para hoy"].firstMatch
    let hasta = Date().addingTimeInterval(100 * lento)
    var seguidas = 0
    repeat {
      if ve(app, "Omitir", 4) != nil {
        omite()
        seguidas = 0
      } else {
        seguidas = campo.exists && campo.isHittable ? seguidas + 1 : 0
      }
    } while seguidas < 3 && Date() < hasta
    guard seguidas >= 3 else { guarda("falta", app); return XCTFail("tras entrar no se ve Inicio") }
    // La cuenta es la misma en todas: cada icono, su tarea
    let tarea = "Regar las plantas de " + icono
    // Con el Mac muy cargado, la nube puede contestar, y salir la presentación, justo al ir a tocar el campo
    for i in 1...3 {
      if let sitio = escrito("Nueva tarea para hoy", 5) { pulsa(sitio, app) }
      if ve(app, "Omitir", 3) == nil { break }
      nota("la presentación sale al ir a escribir (\(i))")
      omite()
    }
    app.typeText(tarea + "\n")
    XCTAssertNotNil(ve(app, tarea, 10), "la tarea no sale en la lista")
    pausa(4)
    vuelve(icono)
    let sigue = ve(app, tarea, 40) != nil
    guarda("37-otra-vez-" + icono, app)
    XCTAssertTrue(sigue, "al volver a abrirla ya no está la sesión, o falta la tarea")
  }

  /// Con el dominio propio para entrar (docs/CONFIGURAR-CUENTAS.md) no se abre otra ventana: se va a Google y se vuelve en la misma
  func test7EntrarMisma() throws {
    guard instala(direccion("PROPIA"), seVe: botonGoogle, icono: "Propia") else { return }
    abre("Propia")
    guard ve(app, botonGoogle, 60) != nil else { guarda("falta", app); return XCTFail("desde el icono no se ve «\(botonGoogle)»") }
    toca(botonGoogle)
    guard let fila = laCuenta(app) else {
      guarda("falta", app)
      nota("no se abre la página para entrar: " + viva() + " · " + ultimos(4))
      nota("medio minuto después: " + (laCuenta(app, 30) != nil ? "la lista de cuentas" : viva() + " · se ve: " + seVe(app)))
      return XCTFail("no se abre la página para entrar")
    }
    guarda("39-misma-ventana", app)
    let bien = entraCon(fila, app)
    guarda("39-misma-dentro", app)
    guard bien else { return XCTFail("no se vuelve a WHIDER con la sesión puesta") }
    seQueda("Propia")
  }

  /// La web publicada: Google tiene que enseñar su página para entrar (rechaza las ventanas que no son de un navegador)
  func test8Google() throws {
    guard instala(direccion("PUBLICADA"), seVe: botonGoogle, icono: "WHIDER") else { return }
    abre(conCarga: false)
    guard ve(app, botonGoogle, 60) != nil else { guarda("falta", app); return XCTFail("desde el icono no se ve «\(botonGoogle)»") }
    guard abreGoogle("38-pagina") else { return }
    let entrar = "correo electrónico o teléfono|email or phone|elige una cuenta|choose an account"
    let hasta = Date().addingTimeInterval(60 * lento)
    var pagina = ""
    repeat {
      pausa(2)
      pagina = textos(ventana())
    } while pagina.range(of: entrar, options: [.regularExpression, .caseInsensitive]) == nil && Date() < hasta
    guarda("38-google", ventana())
    nota("la página de Google: " + String(pagina.prefix(600)))
    XCTAssertNotNil(pagina.range(of: entrar, options: [.regularExpression, .caseInsensitive]), "Google no enseña su página para entrar")
  }
  func textos(_ a: XCUIApplication) -> String {
    (a.staticTexts.allElementsBoundByIndex + a.textFields.allElementsBoundByIndex).prefix(60).map { $0.label }.joined(separator: " | ")
  }

  // MARK: - Sin conexión

  /// La web está apagada: se abre igual desde su icono, con lo que había
  func test5SinConexion() throws {
    vuelve()
    XCTAssertNotNil(ve(app, "Regar las plantas", 30), "sin conexión no está la tarea")
    toca("Cuaderno")
    toca("Compra", "BEGINSWITH")
    XCTAssertNotNil(escrito("Dato 14"), "sin conexión no está la página")
    guarda("20-sin-conexion", app)
  }
}
