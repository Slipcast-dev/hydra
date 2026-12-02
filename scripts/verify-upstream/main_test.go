package main

import (
	"os"
	"testing"
)

func TestOfficialChecksumSignature(t *testing.T) {
	sums, err := os.ReadFile("testdata/SHA2-256SUMS")
	if err != nil {
		t.Fatal(err)
	}
	signature, err := os.ReadFile("testdata/SHA2-256SUMS.sig")
	if err != nil {
		t.Fatal(err)
	}
	if err := verify(sums, signature); err != nil {
		t.Fatalf("official fixture: %v", err)
	}
	if err := verify(append(sums, '\n'), signature); err == nil {
		t.Fatal("accepted changed checksums")
	}
	if err := verify(sums, nil); err == nil {
		t.Fatal("accepted absent signature")
	}
}
