import XCTest

/// Instalar WHIDER en el iPhone con los pasos de su guía (js/ui/install.js) y usarla desde su icono como una persona.
/// Busca cada botón por el nombre que le da la guía: si Safari lo cambia de nombre o de sitio, la prueba falla.
final class Instalar: XCTestCase {
  let safari = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
  let inicio = XCUIApplication(bundleIdentifier: "com.apple.springboard")
  let app = XCUIApplication(bundleIdentifier: "com.apple.webapp")
  let carpeta = ProcessInfo.processInfo.environment["CARPETA"] ?? "/tmp"
  /// Cuántas veces más se espera a cada cosa: en un Mac con Intel, el iPhone simulado va mucho más despacio
  let lento = Double(ProcessInfo.processInfo.environment["LENTO"] ?? "") ?? 1

  // Si algo falla se apunta y se sigue: así una sola pasada enseña todo lo que hay
  override func setUp() { continueAfterFailure = true }

  func direccion(_ cual: String) -> String { ProcessInfo.processInfo.environment[cual] ?? "" }
  func pausa(_ segundos: Double) { Thread.sleep(forTimeInterval: segundos * lento) }

  // MARK: - Mirar, y apuntar lo que se ve

  /// Lo que hay en pantalla: la foto y, en texto, todos sus elementos
  func guarda(_ que: String, _ a: XCUIApplication) {
    try? XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: carpeta + "/" + que + ".png"))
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
      if let x = hay.first(where: { $0.isHittable }) { return x }
      // De la ventana de Safari que se abre encima de una app, Xcode dice que nada se puede tocar, y sí: basta con que esté
      let pantalla = inicio.frame
      if let x = hay.first(where: { !$0.frame.isEmpty && pantalla.contains(CGPoint(x: $0.frame.midX, y: $0.frame.midY)) }) {
        veces += 1
        if veces > 3 { return x }
      } else {
        veces = 0
      }
      usleep(300_000)
    } while Date() < hasta
    return nil
  }
  /// Un toque en su centro
  func pulsa(_ x: XCUIElement) {
    if x.isHittable { x.tap() } else { x.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap() }
  }
  func toca(_ nombre: String, _ como: String = "==") {
    guard let x = ve(app, nombre, 15, como) else { guarda("falta-\(nombre)", app); return XCTFail("no se ve «\(nombre)»") }
    pulsa(x)
  }
  /// Todo lo que hay en la app, de una vez
  func todo() -> [XCUIElementSnapshot] {
    guard let raiz = try? app.snapshot() else { return [] }
    var lista: [XCUIElementSnapshot] = []
    var cola: [XCUIElementSnapshot] = [raiz]
    while let x = cola.popLast() {
      lista.append(x)
      cola.append(contentsOf: x.children)
    }
    return lista
  }
  /// Un texto de la app, también si es lo que hay escrito en un campo
  func escrito(_ t: String, _ segundos: Double = 10) -> XCUIElementSnapshot? {
    let hasta = Date().addingTimeInterval(segundos * lento)
    repeat {
      if let x = todo().first(where: { $0.children.isEmpty && ($0.label.contains(t) || (($0.value as? String) ?? "").contains(t)) }) { return x }
      usleep(500_000)
    } while Date() < hasta
    return nil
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
  /// ¿Está el teclado en la pantalla? Se le da un momento, para que termine de salir o de irse
  func hayTeclado(_ segundos: Double = 4) -> Bool {
    pausa(1)
    return app.keyboards.firstMatch.waitForExistence(timeout: segundos * lento)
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
        if app.keyboards.firstMatch.waitForExistence(timeout: 8 * lento) { return }
      }
    }
    guarda("falta", app)
    XCTFail("no se puede escribir en «\(nombre)»")
  }

  // MARK: - La regla del teclado

  /// Una página con dos botones que ponen el cursor en un campo. Con el primero (durante el toque) sale el teclado; con el
  /// segundo (un momento después), no: por eso WHIDER lo pone siempre durante el toque (U.focusLater, js/core/util.js)
  func test0Teclado() throws {
    safari.launch()
    safari.open(URL(string: direccion("CONTROL"))!)
    guard safari.buttons["En el toque"].waitForExistence(timeout: 90 * lento) else { return XCTFail("no se abre la página de control") }
    sinConsejo(20)
    var sale: [String: Bool] = [:]
    for b in ["Después", "En el toque"] {
      safari.buttons[b].firstMatch.tap()
      pausa(1)
      sale[b] = safari.keyboards.firstMatch.waitForExistence(timeout: 5 * lento)
      safari.buttons["Quitar"].firstMatch.tap()
      pausa(2)
    }
    nota("teclado al poner el cursor durante el toque: \(sale["En el toque"]!) · un momento después: \(sale["Después"]!)")
    XCTAssertTrue(sale["En el toque"]!, "ni durante el toque sale el teclado")
  }

  /// Un toque, un clic. El primero es el que más hace (deja sonar a la app y prepara «Atrás») y no se puede perder. Si se
  /// pierde, se repite sin una cosa y sin la otra, para saber cuál es
  func test0Toques() throws {
    safari.launch()
    func hacenFalta(_ sin: String) -> Int {
      safari.open(URL(string: direccion("WEB") + "?sin=" + sin)!)
      sinConsejo(5)
      guard ve(safari, "Continuar", 60) != nil else { guarda("falta", safari); XCTFail("no sale la presentación"); return 0 }
      pausa(2)
      for i in 1...3 {
        if let x = ve(safari, "Continuar") { pulsa(x) }
        if ve(safari, "Tu perfil", 6) != nil { return i }
      }
      return 0
    }
    let con = hacenFalta("nada")
    nota("toques que hacen falta para pasar de pantalla: \(con)")
    XCTAssertEqual(con, 1, "el primer toque se pierde (0: ninguno de tres hace nada)")
    if con != 1 { nota("sin el sonido: \(hacenFalta("sonido")) · sin el historial: \(hacenFalta("historial"))") }
  }

  // MARK: - Instalarla

  /// Los pasos de la guía, desde una dirección en Safari hasta su icono en la pantalla de inicio. seVe: algo de su primera pantalla
  func instala(_ direccion: String, seVe: String, icono: String) -> Bool {
    func falta(_ que: String) -> Bool { guarda("falta", safari); XCTFail(que); return false }
    safari.launch()
    safari.open(URL(string: direccion)!)
    guard safari.webViews.firstMatch.waitForExistence(timeout: 90 * lento) else { return falta("Safari no abre la página") }
    sinConsejo(20)
    if ve(safari, seVe, 60) == nil { return falta("no se ve «\(seVe)»") }
    guarda("1-safari", safari)

    // «Pulsa Compartir. Si no lo ves, está en el menú que hay junto a la dirección»
    if ve(safari, "Compartir", 3) == nil {
      let alto = safari.frame.height
      let menus = safari.buttons.allElementsBoundByIndex.filter { b in
        b.isHittable && (b.frame.midY > alto * 0.85 || b.frame.midY < alto * 0.15)
          && b.label.range(of: "más|menú|página|more|menu|page", options: [.regularExpression, .caseInsensitive]) != nil
      }
      nota("botones junto a la dirección: " + menus.map { $0.label }.joined(separator: ", "))
      for b in menus + menus {
        b.tap()
        if ve(safari, "Compartir", 8) != nil { break }
        guarda("1-menu-equivocado", safari)
        safari.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.2)).tap()
        pausa(1)
      }
      guarda("2-menu", safari)
    }
    guard let compartir = ve(safari, "Compartir") else { return falta("no se ve «Compartir»") }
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
    guard let anadir = ve(safari, nombre) else { return falta("no se ve «\(nombre)»") }
    pulsa(anadir)
    // El botón se puede pulsar cuando Safari ya tiene el nombre y el icono de la app
    let si = safari.buttons["Añadir"].firstMatch
    let hasta = Date().addingTimeInterval(40 * lento)
    while !(si.exists && si.isEnabled) && Date() < hasta { usleep(500_000) }
    guarda("6-anadir", safari)
    guard si.exists && si.isEnabled else { return falta("no se puede pulsar «Añadir»") }
    si.tap()

    // «Abre WHIDER desde su icono»
    guard inicio.icons[icono].waitForExistence(timeout: 30 * lento) else {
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
  func abre(_ nombre: String = "WHIDER") {
    XCUIDevice.shared.press(.home)
    pausa(1)
    let icono = inicio.icons[nombre].firstMatch
    XCTAssertTrue(icono.waitForExistence(timeout: 10 * lento), "no está el icono")
    for _ in 0..<3 where !icono.isHittable {
      inicio.swipeLeft()
      pausa(1)
    }
    icono.tap()
    XCTAssertTrue(app.wait(for: .runningForeground, timeout: 30 * lento), "no se abre como una app")
  }
  func vuelve(_ nombre: String = "WHIDER") {
    app.terminate()
    pausa(1)
    abre(nombre)
  }

  // MARK: - Usarla

  /// El «+», el Calendario y una página del Cuaderno más larga que la pantalla, con el teclado del iPhone
  func test2Usar() throws {
    vuelve()
    toca("Nueva tarea")
    entra("Nueva tarea", "«+»")
    app.typeText("Llamar al dentista hoy a las 23:50")
    guarda("12-nueva", app)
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
    app.typeText("Compra\n")
    for i in 1...14 { app.typeText("Dato \(i)" + (i < 14 ? "\n" : "")) }
    pausa(1)
    guarda("15-pagina", app)
    guard let linea = escrito("Dato 14") else { return XCTFail("no está lo escrito en la página") }
    let teclado = app.keyboards.firstMatch.frame
    guard let barra = ve(app, "Ocultar el teclado") else { return XCTFail("no se ve la barra del Cuaderno sobre el teclado") }
    nota("última línea \(linea.frame) · barra \(barra.frame) · teclado \(teclado)")
    XCTAssertLessThanOrEqual(barra.frame.maxY, teclado.minY + 2, "el teclado tapa la barra del Cuaderno")
    XCTAssertLessThanOrEqual(linea.frame.maxY, barra.frame.minY + 2, "la barra del Cuaderno tapa la línea que se escribe")
    XCTAssertGreaterThan(linea.frame.minY, 40, "la línea que se escribe queda fuera de la pantalla")
    barra.tap()
    pausa(2)
    vuelve()
    toca("Cuaderno")
    toca("Compra", "BEGINSWITH")
    XCTAssertNotNil(escrito("Dato 14"), "al volver a abrirla, la página no tiene lo escrito")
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
    guard let linea = escrito("Dato 14") else { return XCTFail("no está la página") }
    app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: linea.frame.midX, dy: linea.frame.midY)).tap()
    if !hayTeclado() { guarda("falta", app); return XCTFail("al tocar una línea no sale el teclado") }
    app.typeText("\n")
    toca("Casilla")
    if hayTeclado() { app.typeText("Pan\n") } else { XCTFail("al poner una casilla se cierra el teclado") }
    XCTAssertNotNil(escrito("Pan", 5), "la casilla no tiene lo escrito")
    if hayTeclado() { app.typeText("/") }
    guarda("18-menu", app)
    toca("Tabla", "BEGINSWITH")
    if hayTeclado() { app.typeText("Leche") } else { XCTFail("al poner una tabla se cierra el teclado") }
    XCTAssertNotNil(escrito("Leche", 5), "la tabla no tiene lo escrito")
    guarda("19-tabla", app)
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
    let clases: [XCUIElement.ElementType] = [.staticText, .button, .textField, .textView]
    for s in ["Inicio", "Tareas", "Calendario", "Cuaderno", "Compra"] {
      toca(s, s == "Compra" ? "BEGINSWITH" : "==")
      pausa(2)
      guarda("16-girado-" + s, app)
      let tapado = todo().filter { x in
        clases.contains(x.elementType) && !x.label.isEmpty && x.frame.width > 0 && x.frame.maxY > 0 && x.frame.minY < alto
          && x.frame.maxX > 0 && x.frame.minX < ancho && (x.frame.minX < 44 || x.frame.maxX > ancho - 44)
      }.map { $0.label + " \($0.frame)" }
      nota("girado, " + s + ": " + (tapado.isEmpty ? "nada junto a los lados" : tapado.joined(separator: " · ")))
      // En las demás hay filas que se deslizan de lado, y es normal que lleguen al borde
      if s == "Inicio" || s == "Compra" { XCTAssertEqual(tapado, [], s + ": debajo de la muesca") }
    }
  }
  override func tearDown() { XCUIDevice.shared.orientation = .portrait }

  // MARK: - Entrar con la cuenta

  /// La web de esta prueba usa las cuentas de los emuladores de Firebase; ya hay una, y su ventana la ofrece
  let botonGoogle = "Continuar con Google"
  let cuenta = "persona@example.com"

  /// ¿Dónde ha quedado la ventana para entrar: encima de la app o en Safari?
  func ventana() -> XCUIApplication { safari.state == .runningForeground && app.state != .runningForeground ? safari : app }

  /// En Safari: la ventana de Google es otra pestaña, y al terminar se vuelve a WHIDER con la sesión puesta
  func test6EntrarSafari() throws {
    safari.launch()
    safari.open(URL(string: direccion("CUENTAS"))!)
    sinConsejo(20)
    guard let boton = ve(safari, botonGoogle, 60) else { guarda("falta-safari", safari); return XCTFail("no se ve «\(botonGoogle)»") }
    guarda("30-safari", safari)
    pulsa(boton)
    guard let fila = ve(safari, cuenta, 40, "CONTAINS") else { guarda("falta-safari", safari); return XCTFail("en Safari no se abre la ventana para entrar") }
    guarda("31-safari-ventana", safari)
    pulsa(fila)
    let dentro = ve(safari, "Omitir", 40) != nil
    guarda("32-safari-dentro", safari)
    XCTAssertTrue(dentro, "en Safari no se vuelve a WHIDER con la sesión puesta")
  }

  /// Desde el icono: cerrar la ventana sin entrar deja volver a intentarlo, y al entrar se vuelve con la sesión puesta
  func test7EntrarIcono() throws {
    guard instala(direccion("CUENTAS"), seVe: botonGoogle, icono: "Cuentas") else { return }
    abre("Cuentas")
    guard ve(app, botonGoogle, 60) != nil else { guarda("falta", app); return XCTFail("desde el icono no se ve «\(botonGoogle)»") }
    guarda("33-icono", app)
    toca(botonGoogle)
    pausa(8)
    nota("al pulsar «\(botonGoogle)»: la app \(app.state.rawValue), Safari \(safari.state.rawValue) (4 es delante)")
    guarda("34-icono-ventana", ventana())
    XCTAssertNotNil(ve(ventana(), cuenta, 40, "CONTAINS"), "desde el icono no se abre la ventana para entrar")

    // Se cierra sin haber entrado
    let cierra = NSPredicate(format: "label IN %@", ["Cerrar", "Listo", "OK", "Hecho", "Aceptar", "Close", "Done"])
    if let x = ventana().buttons.matching(cierra).allElementsBoundByIndex.first(where: { $0.isHittable }) {
      nota("la ventana se cierra con «\(x.label)»")
      x.tap()
      pausa(12)
      guarda("35-icono-cerrada", app)
      toca(botonGoogle)
      if ve(ventana(), cuenta, 40, "CONTAINS") == nil { guarda("falta-otra-vez", ventana()); XCTFail("tras cerrar la ventana sin entrar, el botón ya no responde") }
    } else {
      nota("no se ve con qué cerrar la ventana")
      vuelve("Cuentas")
      toca(botonGoogle)
    }
    guard let fila = ve(ventana(), cuenta, 40, "CONTAINS") else { guarda("falta", ventana()); return XCTFail("no se ve la cuenta en la ventana") }
    pulsa(fila)
    let dentro = ve(app, "Omitir", 40)
    guarda("36-icono-dentro", ventana())
    guard dentro != nil else { return XCTFail("desde el icono no se vuelve a WHIDER con la sesión puesta") }
    omite()
    let campo = app.textFields["Nueva tarea para hoy"].firstMatch
    guard campo.waitForExistence(timeout: 20 * lento) else { guarda("falta", app); return XCTFail("tras entrar no se ve Inicio") }
    campo.tap()
    app.typeText("Regar las plantas\n")
    XCTAssertNotNil(ve(app, "Regar las plantas", 10), "la tarea no sale en la lista")
    pausa(4)
    vuelve("Cuentas")
    let sigue = ve(app, "Regar las plantas", 40) != nil
    guarda("37-icono-otra-vez", app)
    XCTAssertTrue(sigue, "al volver a abrirla ya no está la sesión, o falta la tarea")
  }

  /// La web publicada: Google tiene que enseñar su página para entrar (rechaza las ventanas que no son de un navegador)
  func test8Google() throws {
    guard instala(direccion("PUBLICADA"), seVe: botonGoogle, icono: "WHIDER") else { return }
    abre()
    guard ve(app, botonGoogle, 60) != nil else { guarda("falta", app); return XCTFail("desde el icono no se ve «\(botonGoogle)»") }
    toca(botonGoogle)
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
