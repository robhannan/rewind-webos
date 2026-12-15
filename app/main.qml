import QtQuick 2.6
import Eos.Window 0.1
import QtQuick.Window 2.2

WebOSWindow {
    id: win
    width: 1920
    height: 1080
    windowType: "_WEBOS_WINDOW_TYPE_SCREENSAVER"
    appId: "com.webos.app.screensaver"
    title: "Rewind"
    visible: true
    color: "black"
    property string base: "file:///media/developer/rewind/current/"
    property var deck: []
    property var stats: []
    property int cursor: 0
    property int turn: 0
    property int minutes: 30
    property bool dark: false
    property int tick: 0
    FontLoader { id: display; source: win.base+"Serif.ttf" }
    FontLoader { id: italic; source: win.base+"Italic.ttf" }
    FontLoader { id: caps; source: win.base+"Cinzel.ttf" }
    function loadDeck() {
        var req = new XMLHttpRequest()
        req.onreadystatechange = function() {
            if (req.readyState !== XMLHttpRequest.DONE) return
            try {
                var data = JSON.parse(req.responseText)
                if (!data.cards.length) return
                deck = data.cards
                stats = data.stats
                minutes = data.midnight || 30
                cursor = (Date.now()-data.generated<900000) ? 0 : Math.floor(Math.random()*deck.length)
                next()
            } catch(e) { console.warn("Rewind data: "+e) }
        }
        req.open("GET","file:///media/developer/rewind/deck.json")
        req.send()
    }
    function next() {
        if (dark || !deck.length) return
        var slot = turn++ % 2 === 0 ? first : second
        slot.active = false
        slot.entry = deck[cursor++ % deck.length]
        slot.z = turn
        slot.active = true
        advance.interval = (slot.entry.duration || 16000)-2000
        advance.restart()
        retire.restart()
    }
    Timer { id: advance; onTriggered: win.next() }
    Timer { id: retire; interval: 2400; onTriggered: { if (first.z < second.z) first.active=false; else second.active=false } }
    Timer { interval: win.minutes*60000; running:true; onTriggered: {win.dark=true;first.active=false;second.active=false;night.flash()} }
    Component.onCompleted: loadDeck()
    Item {
        id: stage
        anchors.fill: parent
        Loader { id:first; anchors.fill:parent; property var entry; active:false; sourceComponent:slide }
        Loader { id:second; anchors.fill:parent; property var entry; active:false; sourceComponent:slide }
    }
    Component {
        id:slide
        Item {
            id: card
            property var info: parent.entry
            property bool strips: info.type==="strips"
            property bool wall: info.type==="wall"
            property bool annual: info.annual
            property int duration: info.duration || 16000
            property var primary: info.items[0]
            opacity: strips ? 1 : 0
            NumberAnimation on opacity { running: !card.strips; from:0; to:1; duration:1800; easing.type:Easing.InOutQuad }
            Component.onCompleted: {
                if (strips) body.opacity=1
                else reveal.start()
            }
            Item {
                id:body
                anchors.fill:parent
                Rectangle { anchors.fill:parent; color:"#09090b"; visible:!card.strips }
                Image {
                    visible:!card.strips && !card.wall
                    anchors.fill:parent
                    source:visible ? card.primary.bg : ""
                    asynchronous:true
                    cache:false
                    fillMode:Image.PreserveAspectCrop
                    NumberAnimation on scale { from:1; to:1.12; duration:card.duration; running:!card.strips && !card.wall }
                }
                Repeater {
                    model:card.strips ? card.info.items.length : 0
                    delegate: Item {
                        id: panel
                        property real span: stage.width / card.info.items.length
                        property real gap: span*0.0097+7
                        property bool first: index===0
                        property bool last: index===card.info.items.length-1
                        // Panels tile edge to edge; each brings its own black bars so the
                        // separators are solid from the first frame of the entrance.
                        width:span+(first?120:0)+(last?120:0)
                        height:1400
                        x:span*index-(first?120:0)
                        y:-1670
                        rotation:8
                        Item {
                            anchors.fill:parent
                            clip:true
                            // Clip inside a layer: a clip on this rotated item without one makes
                            // Qt 5.9's batch renderer segfault on the CX.
                            layer.enabled:true
                            layer.smooth:true
                            Rectangle { anchors.fill:parent; color:"black" }
                            Image {
                                anchors.centerIn:parent
                                width:panel.width+215
                                height:Math.max(1230,width*1.5)
                                rotation:-8
                                source:card.info.items[index].poster
                                fillMode:Image.PreserveAspectCrop
                                asynchronous:true
                                cache:false
                                smooth:true
                                NumberAnimation on scale { from:1.01;to:1.1;duration:card.duration }
                            }
                        }
                        // Rectangle antialiasing smooths the rotated edges (no MSAA on Qt 5.9)
                        // and hides the aliased clip edge underneath.
                        Rectangle { visible:!panel.first; x:-panel.gap/2; width:panel.gap; y:-4; height:panel.height+8; color:"black"; antialiasing:true }
                        Rectangle { visible:!panel.last; x:panel.width-panel.gap/2; width:panel.gap; y:-4; height:panel.height+8; color:"black"; antialiasing:true }
                        SequentialAnimation on y {
                            PauseAnimation { duration: 100+index*145 }
                            NumberAnimation { from:-1670;to:-160;duration:1300;easing.type:Easing.InOutCubic }
                        }
                    }
                }
                Repeater {
                    model:card.wall ? card.info.cols : 0
                    delegate: Item {
                        id: column
                        property int col: index
                        property int count: Math.ceil((card.info.items.length-col)/card.info.cols)
                        property real pitch: width*1.5+8
                        width: (card.annual?1920:1220)/card.info.cols-8
                        x:(card.annual?0:700)+col*(width+8)
                        property real offset: (col*0.37%1)*pitch
                        property real start: (Math.floor(Date.now()/card.duration)%count)*pitch
                        property real travel: Math.min(count*pitch,card.duration*.046)
                        property real phase:0
                        NumberAnimation on phase {from:0;to:column.travel;duration:card.duration}
                        Repeater {
                            model:Math.ceil(1080/column.pitch)+2
                            Image {
                                property real displacement: column.start+column.offset+(column.col%2===0?column.phase:-column.phase)
                                property int row: (Math.floor(displacement/column.pitch)+index-1+column.count*4)%column.count
                                width:column.width
                                height:column.pitch-8
                                y:(index-1)*column.pitch-((displacement%column.pitch+column.pitch)%column.pitch)
                                source:card.info.items[column.col+row*card.info.cols].poster
                                fillMode:Image.PreserveAspectCrop
                                asynchronous:true
                            }
                        }
                    }
                }
                Rectangle {
                    anchors.fill:parent
                    opacity:card.wall?caption.opacity:(card.strips?Math.min(1,caption.opacity+0.15):1)
                    gradient:Gradient {
                        GradientStop {position:0;color:card.wall?"#55000000":"#08000000"}
                        GradientStop {position:0.42;color:card.wall?"#aa000000":"#00000000"}
                        GradientStop {position:1;color:card.wall?"#77000000":"#e8000000"}
                    }
                }
            }
            NumberAnimation {id:reveal;target:body;property:"opacity";from:0;to:1;duration:950}
            Column {
                id:caption
                opacity:0
                width:card.wall&&!card.annual?680:1760
                anchors.horizontalCenter:parent.horizontalCenter
                anchors.horizontalCenterOffset:card.wall&&!card.annual?-600:0
                y:card.wall?(1080-height)/2:976-height
                spacing:17
                Image {
                    id:logo
                    visible:source.toString()!=="" && status===Image.Ready
                    source:card.primary.logo||""
                    anchors.horizontalCenter:parent.horizontalCenter
                    width:940;height:visible?Math.min(218,940*implicitHeight/Math.max(1,implicitWidth)):0
                    asynchronous:true
                    fillMode:Image.PreserveAspectFit
                }
                Text {
                    width:parent.width;horizontalAlignment:Text.AlignHCenter
                    text:card.strips||card.wall||!logo.visible?card.info.title:(card.info.subtitle||"")
                    visible:text.length>0
                    font.family:display.name;font.pixelSize:card.strips||card.wall?82:59;minimumPixelSize:32;fontSizeMode:Text.Fit
                    color:"#fff5e7";style:Text.Raised;styleColor:"black";textFormat:Text.PlainText
                }
                Text {
                    width:parent.width;horizontalAlignment:Text.AlignHCenter
                    text:card.info.caption||"";visible:text.length>0
                    font.family:caps.name;font.pixelSize:33;font.letterSpacing:4;font.capitalization:Font.AllUppercase
                    color:"#ecd0a2";textFormat:Text.PlainText
                }
                Text {
                    width:parent.width;horizontalAlignment:Text.AlignHCenter
                    text:card.info.note||"";visible:text.length>0
                    font.family:italic.name;font.pixelSize:39;color:"#f6ece1";textFormat:Text.PlainText
                }
                SequentialAnimation on opacity {
                    PauseAnimation { duration:2100 }
                    NumberAnimation {from:0;to:1;duration:1200}
                    PauseAnimation {duration:6500}
                    NumberAnimation {from:1;to:0;duration:1800}
                }
            }
        }
    }
    Item {
        id:night
        anchors.fill:parent
        visible:win.dark || !win.deck.length
        property int cycle:0
        function flash(){
            var c = cycle++%4
            var item=deck.length?deck[Math.floor(Math.random()*deck.length)]:null
            stamp.x=100+Math.random()*860
            stamp.y=90+Math.random()*650
            mark.source=c===1 && item ? (item.items[0].logo||"") : ""
            clock.text=c===3 && stats.length?stats[Math.floor(Math.random()*stats.length)]:
                mark.source.toString()!==""?(item.note||""):Qt.formatTime(new Date(),"HH:mm")
            fade.restart()
        }
        Timer {interval:30000;running:night.visible;repeat:true;onTriggered:night.flash()}
        Column {
            id:stamp;opacity:0;width:850;spacing:16
            Image {id:mark;width:490;height:115;fillMode:Image.PreserveAspectFit;visible:status===Image.Ready;anchors.horizontalCenter:parent.horizontalCenter}
            Text {id:clock;anchors.horizontalCenter:parent.horizontalCenter;horizontalAlignment:Text.AlignHCenter;lineHeight:1.15;color:"#ded4c7";font.family:display.name;font.pixelSize:text.length>6?38:77}
        }
        SequentialAnimation {id:fade;NumberAnimation {target:stamp;property:"opacity";from:0;to:.25;duration:3000}
            PauseAnimation {duration:4000}
            NumberAnimation {target:stamp;property:"opacity";to:0;duration:3000}
        }
    }
}
