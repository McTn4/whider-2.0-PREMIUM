import XCTest

/// Instalar WHIDER en el iPhone con los pasos de su guía (js/ui/install.js) y usarla desde su icono.
/// Busca cada botón por el nombre que le da la guía: si Safari lo cambia de nombre o de sitio, la prueba falla.
final class Instalar: XCTestCase {
  let safari = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
  let inicio = XCUIApplication(bundleIdentifier: "com.apple.springboard")
  let app = XCUIApplication(bundleIdentifier: "com.apple.webapp")
  let entorno = ProcessInfo.processInfo.environment

  override func setUp() { continueAfterFailure = false }

  /// Lo que hay en pantalla: la foto y, en texto, todos sus elementos
  func guarda(_ que: String, _ a: XCUIApplication) {
    let d = entorno["CARPETA"] ?? "/tmp"
    try? XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: d + "/" + que + ".png"))
    try? a.debugDescription.write(toFile: d + "/" + que + ".txt", atomically: true, encoding: .utf8)
  }
  func ve(_ a: XCUIApplication, _ nombre: String, _ segundos: Double = 5) -> XCUIElement? {
    let e = a.descendants(matching: .any).matching(NSPredicate(format: "label == %@", nombre))
    let hasta = Date().addingTimeInterval(segundos)
    repeat {
      if let x = e.allElementsBoundByIndex.first(where: { $0.isHittable }) { return x }
      usleep(300_000)
    } while Date() < hasta
    return nil
  }

  func test1Instalar() throws {
    safari.launch()
    safari.open(URL(string: entorno["WEB"]!)!)
    XCTAssertTrue(safari.webViews.firstMatch.waitForExistence(timeout: 60), "Safari no abre WHIDER")
    _ = ve(safari, "Omitir", 30)
    guarda("1-safari", safari)

    // «Pulsa Compartir. Si no lo ves, está en el menú que hay junto a la dirección»
    if ve(safari, "Compartir", 3) == nil {
      let m = safari.frame
      let menus = safari.buttons.allElementsBoundByIndex.filter { b in
        b.isHittable && (b.frame.midY > m.height * 0.85 || b.frame.midY < m.height * 0.15) && b.label.range(of: "más|menú|página|more|menu|page", options: [.regularExpression, .caseInsensitive]) != nil
      }
      for b in menus {
        b.tap()
        if ve(safari, "Compartir", 3) != nil { break }
        guarda("1-menu-equivocado", safari)
        safari.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.2)).tap()
      }
      guarda("2-menu", safari)
    }
    guard let compartir = ve(safari, "Compartir") else { return XCTFail("no se ve «Compartir»") }
    compartir.tap()
    sleep(3)
    guarda("3-compartir", safari)

    // «Elige «Añadir a pantalla de inicio». Si no lo ves, pulsa «Ver más» o desliza la lista hacia arriba»
    let nombre = "Añadir a pantalla de inicio"
    if ve(safari, nombre, 2) == nil, let mas = ve(safari, "Ver más", 2) { mas.tap(); sleep(2); guarda("4-ver-mas", safari) }
    for _ in 0..<4 where ve(safari, nombre, 2) == nil { safari.swipeUp() }
    guarda("5-lista", safari)
    guard let anadir = ve(safari, nombre) else { return XCTFail("no se ve «\(nombre)»") }
    anadir.tap()
    sleep(2)
    guarda("6-anadir", safari)
    guard let si = ve(safari, "Añadir", 10) else { return XCTFail("no se ve «Añadir»") }
    si.tap()

    // «Abre WHIDER desde su icono»
    XCTAssertTrue(inicio.icons["WHIDER"].waitForExistence(timeout: 30), "no sale el icono de WHIDER")
    sleep(2)
    guarda("7-inicio", inicio)
    try abre()
    guarda("8-app", app)
    if let omitir = ve(app, "Omitir", 20) { omitir.tap(); sleep(2) }
    let campo = app.textFields["Nueva tarea para hoy"].firstMatch
    XCTAssertTrue(campo.waitForExistence(timeout: 20), "no se ve el campo de Inicio")
    campo.tap()
    sleep(1)
    guarda("9-teclado", app)
    campo.typeText("Regar las plantas\n")
    XCTAssertNotNil(ve(app, "Regar las plantas", 10), "la tarea no sale en la lista")
    guarda("10-tarea", app)
    sleep(2)
    try sigue()

    // Girado, la muesca queda a un lado: nada puede quedar debajo
    XCUIDevice.shared.orientation = .landscapeLeft
    sleep(3)
    guarda("12-girado", app)
    let ancho = app.frame.width
    XCTAssertGreaterThan(ancho, app.frame.height, "la app no gira")
    let todo = [app.staticTexts, app.buttons, app.textFields].flatMap { $0.allElementsBoundByIndex }
    let tapado = todo.filter { $0.isHittable && ($0.frame.minX < 44 || $0.frame.maxX > ancho - 44) }.map { $0.label }
    XCTAssertEqual(tapado, [], "debajo de la muesca")
    XCUIDevice.shared.orientation = .portrait
  }

  /// La web está apagada: se abre igual desde su icono, con lo que había
  func test2SinConexion() throws { try sigue() }

  func abre() throws {
    XCUIDevice.shared.press(.home)
    sleep(1)
    let icono = inicio.icons["WHIDER"].firstMatch
    XCTAssertTrue(icono.waitForExistence(timeout: 10), "no está el icono")
    icono.tap()
    XCTAssertTrue(app.wait(for: .runningForeground, timeout: 30), "no se abre como una app")
  }
  func sigue() throws {
    app.terminate()
    sleep(1)
    try abre()
    XCTAssertNotNil(ve(app, "Regar las plantas", 30), "al volver a abrirla no está la tarea")
    guarda("11-de-vuelta", app)
  }
}
