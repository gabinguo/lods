# Security

lods runs on your machine, reads your repositories and listens on `127.0.0.1`.
Please report a way to get past that privately, with **Report a vulnerability**
under this repository's Security tab, rather than in a public issue.

Known by design: with `--host`, anyone who can reach the port can read the
repository and write comments, since there is no login.
