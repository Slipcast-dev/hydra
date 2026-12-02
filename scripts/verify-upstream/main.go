// Verify the upstream detached signature over the exact checksum bytes.
// The armored publisher key is embedded at build time; no key servers or user keyring.
package main

import (
	"bytes"
	_ "embed"
	"fmt"
	"io"
	"os"

	"github.com/ProtonMail/go-crypto/openpgp"
)

//go:embed yt-dlp.asc
var publisherKey []byte

func readBounded(path string) ([]byte, error) {
	const limit = 65536
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	data, err := io.ReadAll(io.LimitReader(f, limit+1))
	if err == nil && (len(data) == 0 || len(data) > limit) {
		return nil, fmt.Errorf("invalid input length")
	}
	return data, err
}

func verify(contents, signature []byte) error {
	keys, err := openpgp.ReadArmoredKeyRing(bytes.NewReader(publisherKey))
	if err != nil {
		return err
	}
	if len(keys) != 1 {
		return fmt.Errorf("expected one upstream key")
	}
	if bytes.HasPrefix(signature, []byte("-----BEGIN PGP SIGNATURE-----")) {
		_, err = openpgp.CheckArmoredDetachedSignature(keys, bytes.NewReader(contents), bytes.NewReader(signature), nil)
	} else {
		_, err = openpgp.CheckDetachedSignature(keys, bytes.NewReader(contents), bytes.NewReader(signature), nil)
	}
	return err
}

func run(args []string) error {
	if len(args) != 2 {
		return fmt.Errorf("usage: hydra-verify-upstream CHECKSUMS SIGNATURE")
	}
	sums, err := readBounded(args[0])
	if err != nil {
		return err
	}
	signature, err := readBounded(args[1])
	if err != nil {
		return err
	}
	return verify(sums, signature)
}

func main() {
	if err := run(os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, "yt-dlp signature verification:", err)
		os.Exit(1)
	}
}
