# Post vom BSI über meinen Server

Dein Hoster leitet dir eine Mail weiter, im Betreff steht «CERT-Bund» oder «BSI». Meistens geht es darum, dass ein Dienst auf deinem Server aus dem Internet erreichbar ist und es nicht sein sollte. Das heisst noch nicht, dass jemand drin war. Es gibt aber auch Meldungen über Server mit Schadprogramm, also lies zuerst, was genau drinsteht.

## Woher die Mail kommt

Organisationen wie Shadowserver suchen das Internet jeden Tag nach offenen Diensten ab. Das BSI bekommt die Ergebnisse für Deutschland und schickt sie automatisch an den Hoster, zu dem die IP-Adresse gehört. Nur der Hoster weiss, dass es dein Server ist. [So beschreibt es das BSI](https://www.bsi.bund.de/DE/Themen/Unternehmen-und-Organisationen/Cyber-Sicherheitslage/Reaktion/CERT-Bund/CERT-Bund-Reports/cert-bund-reports_node.html).

Oft geht es um Redis, MongoDB, Elasticsearch, Memcached, DNS oder den Portmapper auf Port 111. Für diese und zehn weitere hat das BSI [eigene Anleitungen](https://www.bsi.bund.de/DE/Themen/Unternehmen-und-Organisationen/Cyber-Sicherheitslage/Reaktion/CERT-Bund/CERT-Bund-Reports/HowTo/howto_node.html).

## Nachschauen

In der Mail stehen der Dienst, die IP-Adresse und die Uhrzeit in UTC. Auf dem Server siehst du, was gerade wartet:

```
sudo ss -tulnp
```

Alles mit `0.0.0.0`, `[::]` oder `*` vor dem Port wartet in jedem Netz. Steht dort die öffentliche Adresse deines Servers, ist es auch von aussen zu erreichen. `127.` und `[::1]` erreicht nur der Server selbst.

Dann von aussen, zum Beispiel von deinem Laptop zu Hause. Hier für Redis:

```
nc -zv -w 5 DEIN-SERVER 6379
```

Auf dem Mac heisst es `-G 5` statt `-w 5`. Steht da `succeeded`, ist der Dienst von aussen erreichbar. Das geht nur für TCP. Bei UDP, etwa beim Portmapper oder bei DNS, sagt dir `nc` nichts Sicheres.

## Zumachen

- Brauchst du den Dienst nicht, schalte ihn aus. Beim Portmapper: `sudo systemctl disable --now rpcbind.socket rpcbind.service`. Die Meldung danach klingt nach einem Fehler. Schau mit `ss` noch einmal nach. Wer NFS benutzt, braucht ihn vielleicht.
- Brauchst du ihn nur auf dem Server, lass ihn auf `127.0.0.1` warten.
- Läuft er in Docker, reicht ufw nicht. Docker macht seine eigenen Regeln daran vorbei. Schreib `127.0.0.1:` vor den Port, oder nimm die Firewall deines Hosters.

Wenn es geklappt hat, kommen keine Meldungen mit einer späteren Uhrzeit mehr.

## Muss ich antworten?

Dem BSI nicht. Die Mails verschickt ein Automat, und Antworten an die Absenderadresse liest niemand.

Beim Hoster steht es in seiner Mail. Hat er deinen Server gesperrt, musst du dich bei ihm melden. Wie das geht, steht in der Hilfe von [Hetzner](https://docs.hetzner.com/de/robot/dedicated-server/troubleshooting/guideline-in-case-of-server-locking/) und [netcup](https://www.netcup.com/de/helpcenter/dokumentation/sicherheit/abuse-hinweise).

## Den Rest finden, bevor die nächste Mail kommt

Ich habe dafür ein kleines Programm gebaut. [Senn](/) ist gratis und zeigt dir, welche Ports auf deinem Server offen sind und von wo man sie wohl erreicht. Deine Firewall kann es noch nicht lesen, und es spricht bisher nur Englisch.
