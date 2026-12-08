@echo off
rem Explore 5.3 (Jim Lippard, Multics BASIC, 1980): the author's BASIC on his
rem MBasic interpreter.  Type "help" in the game, "run.bat --help" for the
rem options.  Saved games and the winners' tablet are kept in saves.
rem The Perl beside this file runs explore.pl; Perl's own environment
rem variables are cleared so that an installed Perl cannot lend it modules.
setlocal
set PERL5LIB=
set PERLLIB=
set PERL5OPT=
set PERL5DB=
set PERLIO=
set PERL_UNICODE=
set PERL_HASH_SEED=
set PERL5SHELL=
"%~dp0perl\bin\perl.exe" "%~dp0explore.pl" %*
